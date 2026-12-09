'use strict';
// Deterministic teaching simulations, not a C/C++/Python interpreter.
const scenarios = [
  {id:'memory',title:'C · Heap ownership and aliases',intro:'Trace two pointers to the same heap allocation. Addresses are symbolic.',
    steps:[
      {code:'int *p = malloc(sizeof *p);',state:['p → H1','q: not declared','H1: allocated, uninitialized'],question:'What must be checked before accessing H1?',choices:['p is not NULL','H1 equals zero','p is on the heap'],correct:0,why:'Allocation can fail. The pointer variable and heap object are distinct.'},
      {code:'*p = 42; int *q = p;',state:['p → H1','q → H1','H1: 42, allocated'],question:'Do p and q refer to separate objects?',choices:['Yes','No, both point to H1','Only in a 64-bit program'],correct:1,why:'Copying a pointer copies an address, not the pointed-to object.'},
      {code:'free(p); p = NULL;',state:['p → NULL','q → H1 (dangling)','H1: released'],question:'Which action is safe next?',choices:['Read *q','free(q)','Set q = NULL without dereferencing'],correct:2,why:'Both dereference and double free would be invalid. Nulling p does not update q.'},
      {code:'q = NULL;',state:['p → NULL','q → NULL','H1: released'],question:'What prevented a double free?',choices:['An explicit single-owner lifetime rule','The address H1 was zero','malloc automatically clears aliases'],correct:0,why:'An ownership rule ensures there is exactly one release; aliases must no longer be used.'}
    ]},
  {id:'oop',title:'C++ · Virtual dispatch and slicing',intro:'Follow a derived object through a base reference and a by-value copy.',
    steps:[
      {code:'struct Base { virtual int value() const { return 1; } };',state:['Base::value → 1','Dynamic dispatch enabled'],question:'What allows a derived override to be selected through a base reference?',choices:['virtual','static','private'],correct:0,why:'A virtual member function permits runtime dispatch.'},
      {code:'struct Derived : Base { int value() const override { return 9; } }; Derived d;',state:['d: Derived','Base subobject + derived identity','Derived::value → 9'],question:'What does override check?',choices:['That the object is heap allocated','That the declaration overrides a virtual base function','That no base class exists'],correct:1,why:'The compiler verifies that the signature overrides a virtual base member.'},
      {code:'Base& ref = d; ref.value();',state:['ref → d','Dynamic type: Derived','Result: 9'],question:'Which implementation executes?',choices:['Base::value','Neither','Derived::value'],correct:2,why:'The reference preserves the dynamic type of the object.'},
      {code:'Base copy = d; copy.value();',state:['copy: separate Base object','Derived part sliced away','Result: 1'],question:'Why does the result change?',choices:['By-value copying slices the derived object','Virtual dispatch is permanently disabled','ref was deleted'],correct:0,why:'The new object has dynamic type Base; no Derived identity remains.'}
    ]},
  {id:'python',title:'Python · Boundary-driven testing',intro:'Design tests for a function that accepts readings from 0 to 100 inclusive.',
    steps:[
      {code:'def valid(x): return 0 < x < 100',state:['Lower bound: excluded','Upper bound: excluded','Specification: both inclusive'],question:'Which case exposes a defect?',choices:['50','0','101'],correct:1,why:'The specification accepts zero, but the implementation rejects it.'},
      {code:'assert valid(0) is True',state:['Expected: True','Actual: False','Test: FAIL'],question:'What is the next useful change?',choices:['Delete the failing test','Change the requirements silently','Fix the inclusive comparison'],correct:2,why:'A failing test captures the mismatch with the stated requirement.'},
      {code:'def valid(x): return 0 <= x <= 100',state:['0: True','100: True','101: False'],question:'Which inputs cover both boundaries and their immediate neighbors?',choices:['-1, 0, 1, 99, 100, 101','50 only','0, 100 only'],correct:0,why:'Values immediately inside and outside each limit expose off-by-one errors.'},
      {code:'for x, expected in cases: assert valid(x) == expected',state:['All six integer cases pass','No external services','Type validation is outside this exercise'],question:'What can we conclude?',choices:['Every possible Python input is safe','The six tested integer cases satisfy the specification','Tests replace requirements'],correct:1,why:'Tests establish evidence for the tested cases, not universal correctness.'}
    ]}
];
function answer(scenario, step, choice){
  const item=scenarios.find(s=>s.id===scenario)?.steps[step];
  if(!item||!Number.isInteger(choice)||choice<0||choice>=item.choices.length) return null;
  return {correct:choice===item.correct, explanation:item.why};
}
if(typeof module!=='undefined') module.exports={scenarios,answer};
