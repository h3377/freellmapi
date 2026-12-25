#include <stdio.h>
extern int sum_ref(void);
int main(void){ printf("x86-64 reference: sum = %d\n", sum_ref()); return 0; }
