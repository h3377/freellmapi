// Instruction memory: 256 x 16-bit words, pre-loaded from a hex file.
module imem #(parameter FILE = "program.hex") (
    input  wire [7:0]  addr,
    output wire [15:0] instr
);
    reg [15:0] mem [0:255];
    integer i;
    initial begin
        for (i = 0; i < 256; i = i + 1) mem[i] = 16'hF000; // default HALT
        $readmemh(FILE, mem);
    end
    assign instr = mem[addr];
endmodule
