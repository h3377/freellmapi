// Test harness for the assembly clamp(): same cases as the ARM version.
#include <stdio.h>
extern int clamp(int x, int lo, int hi);

static const struct { int x, lo, hi, expect; } t[] = {
    {   5,   0,  10,   5 },   // inside range
    {  -3,   0,  10,   0 },   // below lo
    {  42,   0,  10,  10 },   // above hi
    {   0,   0,  10,   0 },   // equal to lo
    {  10,   0,  10,  10 },   // equal to hi
    { -50, -20, -10, -20 },   // negative range, below
    { -15, -20, -10, -15 },   // negative range, inside
    {  -5, -20, -10, -10 },   // negative range, above
    {   7,   7,   7,   7 },   // lo == hi
};

int main(void) {
    int fails = 0, n = sizeof t / sizeof t[0];
    for (int i = 0; i < n; i++) {
        int r = clamp(t[i].x, t[i].lo, t[i].hi);
        int ok = (r == t[i].expect);
        fails += !ok;
        printf("%s clamp(%d, %d, %d) = %d (expected %d)\n",
               ok ? "PASS" : "FAIL", t[i].x, t[i].lo, t[i].hi, r, t[i].expect);
    }
    printf(fails ? "FAILED: %d\n" : "ALL %d TESTS PASSED\n", fails ? fails : n);
    return fails != 0;
}
