; clamp_x86_64.asm  --  int clamp(int x, int lo, int hi)
; x86-64 System V AMD64 calling convention (callable from C):
;   x  -> EDI    lo -> ESI    hi -> EDX    return value -> EAX
; Uses only caller-saved registers, so nothing needs to be preserved.
; Build:  nasm -felf64 clamp_x86_64.asm -o clamp_x86_64.o
;         gcc test_clamp.c clamp_x86_64.o -o test_clamp

default rel
global clamp
section .note.GNU-stack noalloc noexec nowrite progbits
section .text

clamp:
    mov     eax, edi        ; eax = x
    cmp     eax, esi        ; x < lo ?   (signed compare)
    jge     .check_hi
    mov     eax, esi        ; yes -> return lo
    ret
.check_hi:
    cmp     eax, edx        ; x > hi ?
    jle     .done
    mov     eax, edx        ; yes -> return hi
.done:
    ret
