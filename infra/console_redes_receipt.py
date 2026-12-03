"""Operation receipts in the adapter's existing private backup directory.
Callers hold the same exclusive service lock for execution and inspection.
"""
import hashlib
import json
import os
import re
import tempfile


def digest(content):
    return hashlib.sha256(content).hexdigest()


class Receipt:
    def __init__(self, directory, key):
        if not isinstance(key, str) or not re.fullmatch('[0-9a-f]{32}', key):
            raise ValueError('Invalid operation identifier')
        self.path = directory / ('operation-' + key + '.json')

    def save(self, state, **fields):
        value = dict(state=state, **fields)
        with tempfile.NamedTemporaryFile(mode='w', dir=self.path.parent, delete=False) as file:
            try:
                json.dump(value, file)
                file.flush()
                os.fsync(file.fileno())
            except BaseException:
                os.unlink(file.name)
                raise
        os.replace(file.name, self.path)
        directory = os.open(self.path.parent, os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
        return value

    def inspect(self, observe):
        if not self.path.exists():
            # Fence a delayed executor before reporting that nothing ran.
            return self.save('failed')
        value = json.loads(self.path.read_text())
        if value['state'] == 'prepared':
            state = observe(value)
            if state == 'applied':
                return self.save(state, result=value['result'])
            if state == 'failed':
                return self.save(state)
            return {'state': 'unknown'}
        return value
