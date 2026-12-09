# Python Projects with Unit Tests — public sample

Goal: implement a tiny sensor reading validator with boundary tests.
Allow 30 minutes. Free sample only.

## Specification
Accept integers between 0 and 100 inclusive. Reject other values, including
booleans (Python bool is a subclass of int). No dependency or network needed.

## Starter (validator.py)
```python
def valid(value):
    return False  # TODO
```

## Tests (test_validator.py)
```python
import unittest
from validator import valid

class ValidatorTests(unittest.TestCase):
    def test_boundaries(self):
        for value, expected in [(-1, False), (0, True), (1, True),
                                (99, True), (100, True), (101, False)]:
            with self.subTest(value=value):
                self.assertEqual(valid(value), expected)

    def test_types(self):
        for value in [True, False, None, "50", 50.0]:
            with self.subTest(value=value):
                self.assertFalse(valid(value))

if __name__ == "__main__":
    unittest.main()
```

Run `python -m unittest -v`; observe failure, implement the function,
run again and explain why each case is needed.

## Reference solution

```python
def valid(value):
    return type(value) is int and 0 <= value <= 100
```

The exact type check intentionally excludes bool and subclasses. If the
requirements change, update the tests. The tests cover the named cases,
not every possible behavior.

Assessment: test-first reasoning (3), boundary handling (3), types (2),
explanation and reproducible run (2).
