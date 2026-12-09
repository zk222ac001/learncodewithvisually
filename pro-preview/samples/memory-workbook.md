# Advanced C Memory Workbook — public sample

Goal: explain heap ownership, aliasing and allocation failure. Allow 25 minutes.
This worksheet is a free sample, not the complete commercial pack.

## Exercise 1: lifetime diagram
Draw pointer variables on the stack and a symbolic heap object H1.

```c
int *p = malloc(sizeof *p);
if (!p) return 1;
*p = 42;
int *q = p;
free(p);
p = NULL;
q = NULL;
```

Include <stdlib.h> and place this fragment in main. Label H1 before
allocation, after assignment and after free. Identify the dangling alias
between free(p) and q = NULL. Do not execute a dangling dereference.

## Exercise 2: repair the ownership contract
A function allocates an integer and returns a pointer. Decide which caller
owns that allocation, when it releases it, and how it signals failure.
Write a function that returns NULL or an initialized allocation; write a
caller that checks the result and releases it exactly once.

## Answer key
1. The copied pointer is an alias, not a new allocation. After free, neither
   pointer may be dereferenced. Null assignment affects only that variable.
2. The caller owns a successful returned allocation and calls free once.
   On NULL, it takes the failure path; no object was allocated.
3. Test successful allocation, the NULL handling branch via a simulated
   allocator failure, and cleanup. Compiler warnings and sanitizers are
   useful evidence, not proof of every possible execution.

Assessment: correct diagrams (4), ownership contract (4), test plan (2).
