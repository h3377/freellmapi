// Minimal single-cycle CPU: PC + imem + control + regfile_4x8 + ALU.
module cpu_top #(parameter PROGRAM = "program.hex") (
    input wire clk,
    input wire rst,
    output wire halted
);
    reg  [7:0]  pc;
    wire [15:0] instr;
    wire [3:0]  opcode = instr[15:12];
    wire [1:0]  rd     = instr[11:10];
    wire [1:0]  rs     = instr[9:8];
    wire [1:0]  rt     = instr[7:6];
    wire [7:0]  imm8   = instr[7:0];

    wire reg_write, alu_op, sel_imm, branch_z, halt;
    wire [7:0] rdata1, rdata2, alu_y;
    wire alu_zero;

    imem #(.FILE(PROGRAM)) im (.addr(pc), .instr(instr));
    control_unit cu (.opcode(opcode), .reg_write(reg_write), .alu_op(alu_op),
                     .sel_imm(sel_imm), .branch_z(branch_z), .halt(halt));

    regfile_4x8 rf (.clk(clk), .we(reg_write & ~rst & ~halted_q), .waddr(rd),
                    .wdata(sel_imm ? imm8 : alu_y),
                    .raddr1(rs), .raddr2(rt), .rdata1(rdata1), .rdata2(rdata2));

    alu_8bit alu (.a(rdata1), .b(rdata2), .op(alu_op), .y(alu_y), .zero(alu_zero));

    wire take_branch = branch_z & (rdata1 == 8'h00);

    reg halted_q;
    assign halted = halted_q;

    always @(posedge clk) begin
        if (rst) begin
            pc <= 8'h00;
            halted_q <= 1'b0;
        end else if (halt) begin
            halted_q <= 1'b1;
        end else if (!halted_q) begin
            pc <= take_branch ? imm8 : pc + 8'd1;
        end
    end
endmodule
