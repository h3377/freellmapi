// 4x8 register file: 1 synchronous write port, 2 combinational read ports.
// NOTE: port list is intentionally stable - Week 14 wires it directly to the Week 6 ALU.
module regfile_4x8 (
    input  wire       clk,
    input  wire       we,        // write enable
    input  wire [1:0] waddr,     // write address
    input  wire [7:0] wdata,     // write data
    input  wire [1:0] raddr1,    // read port 1 address
    input  wire [1:0] raddr2,    // read port 2 address
    output wire [7:0] rdata1,    // read port 1 data (combinational)
    output wire [7:0] rdata2     // read port 2 data (combinational)
);
    reg [7:0] regs [0:3];
    integer i;

    initial for (i = 0; i < 4; i = i + 1) regs[i] = 8'h00;

    always @(posedge clk)
        if (we) regs[waddr] <= wdata;

    assign rdata1 = regs[raddr1];
    assign rdata2 = regs[raddr2];
endmodule
