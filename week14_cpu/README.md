# Week 14 — Minimal single-cycle CPU

Files: `cpu_top.v` (datapath top level), `control_unit.v`, `alu_8bit.v`, `imem.v`,
`regfile_4x8.v` (Week 12, unchanged), `program.hex` (machine code), `cpu_tb.v` (testbench).
Run: `iverilog -o cpu.vvp cpu_top.v alu_8bit.v imem.v control_unit.v regfile_4x8.v cpu_tb.v && vvp cpu.vvp`

## Instruction format (16 bits)
`[15:12] opcode | [11:10] rd | [9:8] rs | [7:6] rt | [7:0] imm8`

| Opcode | Mnemonic | Meaning |
|---|---|---|
| 0001 | ADD rd, rs, rt | rd = rs + rt |
| 0010 | SUB rd, rs, rt | rd = rs - rt |
| 0011 | LDI rd, imm8 | rd = imm8 |
| 0100 | BZ rs, imm8 | if rs == 0 then PC = imm8 |
| 1111 | HALT | stop |

## Hand-assembled program (sum of 5+4+3+2+1)
| Addr | Machine code | Assembly | Encoding |
|---|---|---|---|
| 0 | 3005 | LDI r0, 5 | 0011 00 00 00000101 |
| 1 | 3400 | LDI r1, 0 | 0011 01 00 00000000 |
| 2 | 3801 | LDI r2, 1 | 0011 10 00 00000001 |
| 3 | 3C00 | LDI r3, 0 | 0011 11 00 00000000 |
| 4 | 4008 | BZ r0, 8 | 0100 00 00 00001000 |
| 5 | 1500 | ADD r1, r1, r0 | 0001 01 01 00 000000 |
| 6 | 2080 | SUB r0, r0, r2 | 0010 00 00 10 000000 |
| 7 | 4304 | BZ r3, 4 | 0100 00 11 00000100 (r3 is always 0, so this is a jump) |
| 8 | F000 | HALT | 1111 .... |

## Result and comparison
The CPU halts after 27 cycles with r0 = 0, r1 = 15, r2 = 1, r3 = 0. The sum register r1 = 15 matches
the same loop run as x86-64 software (`sum_ref_x86_64.asm`, which also returns 15), and 5+4+3+2+1 = 15
by hand. The counter ends at 0 in both, because the loop exits when it reaches zero. The constants in r2 and r3
exist only because this CPU has no add-immediate or unconditional jump. The same computation that ran as
instructions in the simulator is now switching activity in an ALU, register file and control unit we built.
