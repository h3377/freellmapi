; Reference: same loop as the CPU program, as x86-64 software.  int sum_ref(void)
global sum_ref
section .note.GNU-stack noalloc noexec nowrite progbits
section .text
sum_ref:
    mov  ecx, 5        ; counter (r0)
    xor  eax, eax      ; sum     (r1)
.loop:
    test ecx, ecx
    jz   .end
    add  eax, ecx
    dec  ecx
    jmp  .loop
.end:
    ret
