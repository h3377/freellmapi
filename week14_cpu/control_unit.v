// Control unit. Instruction format (16 bits):
//   [15:12] opcode  [11:10] rd  [9:8] rs  [7:6] rt  [7:0] imm8
//   0001 ADD  rd = rs + rt
//   0010 SUB  rd = rs - rt
//   0011 LDI  rd = imm8
//   0100 BZ   if (rs == 0) pc = imm8
//   1111 HALT stop
module control_unit (
    input  wire [3:0] opcode,
    output reg        reg_write,
    output reg        alu_op,      // 0 add, 1 sub
    output reg        sel_imm,     // 1: write imm8 to register file (LDI)
    output reg        branch_z,
    output reg        halt
);
    always @* begin
        reg_write = 0; alu_op = 0; sel_imm = 0; branch_z = 0; halt = 0;
        case (opcode)
            4'b0001: begin reg_write = 1; alu_op = 0; end        // ADD
            4'b0010: begin reg_write = 1; alu_op = 1; end        // SUB
            4'b0011: begin reg_write = 1; sel_imm = 1; end       // LDI
            4'b0100: branch_z = 1;                               // BZ
            4'b1111: halt = 1;                                   // HALT
            default: halt = 1;                                   // unknown -> stop
        endcase
    end
endmodule
