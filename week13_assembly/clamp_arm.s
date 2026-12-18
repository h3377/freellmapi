/* clamp_arm.s -- int clamp(int x, int lo, int hi) + red-LED memory-mapped I/O
 * ARMv7, AAPCS: x -> R0, lo -> R1, hi -> R2, result -> R0.
 * Run in CPUlator (ARMv7 DE1-SoC): paste into the editor, Compile and Load, Continue.
 * Red LEDs (LEDR) are at 0xFF200000, 10 bits wide.
 */
        .equ    LEDR_BASE, 0xFF200000

        .global _start
        .text

/* ---- clamp:begin ---- */
clamp:
        cmp     r0, r1              @ x < lo ?  (signed)
        movlt   r0, r1              @ yes -> x = lo
        cmp     r0, r2              @ x > hi ?
        movgt   r0, r2              @ yes -> x = hi
        bx      lr                  @ result in R0
/* ---- clamp:end ---- */

_start:
        ldr     sp, =0x3FFFFFFC     @ stack top (DDR3 end in CPUlator)
        ldr     r4, =tests          @ r4 = pointer into test table
        ldr     r5, =num_tests
        ldr     r5, [r5]            @ r5 = tests remaining
        mov     r6, #0              @ r6 = number of failures

test_loop:
        ldmia   r4!, {r0, r1, r2, r3}   @ x, lo, hi, expected
        mov     r7, r3                  @ keep expected (r7 is callee-saved)
        bl      clamp
        cmp     r0, r7
        addne   r6, r6, #1              @ count a failure
        subs    r5, r5, #1
        bne     test_loop

        /* I/O add-on: clamp one more value and show its low 10 bits on LEDR.
         * clamp(1000, 0, 677) = 677 = 0b1010100101 -> LEDR9,7,5,2,0 light up. */
        ldr     r0, =1000
        mov     r1, #0
        ldr     r2, =677
        bl      clamp
        ldr     r3, =LEDR_BASE
        str     r0, [r3]                @ memory-mapped write: low 10 bits drive the LEDs

done:   b       done                    @ r6 = 0 means all tests passed

        .data
        .align  2
num_tests: .word 9
tests:                                  @ x,    lo,   hi,  expected
        .word    5,   0,  10,   5
        .word   -3,   0,  10,   0
        .word   42,   0,  10,  10
        .word    0,   0,  10,   0
        .word   10,   0,  10,  10
        .word  -50, -20, -10, -20
        .word  -15, -20, -10, -15
        .word   -5, -20, -10, -10
        .word    7,   7,   7,   7
