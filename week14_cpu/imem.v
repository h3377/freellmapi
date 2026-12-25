// Instruction memory: 256 x 16-bit words. The hand-assembled program is built in,
// so no external program.hex file is needed (works on EDA Playground as-is).
module imem (
    input  wire [7:0]  addr,
    output wire [15:0] instr
);
    reg [15:0] mem [0:255];
    integer i;
    initial begin
        for (i = 0; i < 256; i = i + 1) mem[i] = 16'hF000; // default HALT
        mem[0] = 16'h3005;  // LDI r0, 5
        mem[1] = 16'h3400;  // LDI r1, 0
        mem[2] = 16'h3801;  // LDI r2, 1
        mem[3] = 16'h3C00;  // LDI r3, 0
        mem[4] = 16'h4008;  // BZ  r0, 8
        mem[5] = 16'h1500;  // ADD r1, r1, r0
        mem[6] = 16'h2080;  // SUB r0, r0, r2
        mem[7] = 16'h4304;  // BZ  r3, 4
        mem[8] = 16'hF000;  // HALT
    end
    assign instr = mem[addr];
endmodule
