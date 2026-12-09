# C++ OOP Masterclass — public sample

Goal: predict dispatch and distinguish references from copied values.
Allow 25 minutes. Free sample; full commercial pack is not available.

```cpp
#include <iostream>
struct Base {
  virtual ~Base() = default;
  virtual int value() const { return 1; }
};
struct Derived : Base {
  int value() const override { return 9; }
};
int main() {
  Derived d;
  Base& ref = d;
  Base copy = d;
  std::cout << ref.value() << " " << copy.value() << "\n";
}
```

## Tasks
1. Predict both outputs before compiling with C++17.
2. Draw the original object, reference and copied object as separate boxes.
3. Change the by-value operation into a function taking const Base&.
   Verify it returns 9 for d and 1 for a Base object.
4. Explain the purpose of override and the virtual destructor.

## Answer key
The output is 9 1. The reference preserves dynamic type; the value copy
slices the derived part. A const reference preserves polymorphism without
copying. The override specifier catches signature mismatches. A virtual
destructor supports correct destruction through a base pointer when that
pointer owns a derived object.

Assessment: predictions (2), diagram (3), revised function and tests (3),
explanation (2).
