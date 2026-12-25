// 8-bit ALU (ADD / SUB) plus zero flag. op: 0 = add, 1 = sub.
module alu_8bit (
    input  wire [7:0] a,
    input  wire [7:0] b,
    input  wire       op,
    output wire [7:0] y,
    output wire       zero
);
    assign y    = op ? (a - b) : (a + b);
    assign zero = (y == 8'h00);
endmodule
