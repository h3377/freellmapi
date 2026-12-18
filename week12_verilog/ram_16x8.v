// 16x8 synchronous RAM, single read/write port.
// Write: on posedge clk when we=1.  Read: registered, data valid after the clock edge.
module ram_16x8 (
    input  wire       clk,
    input  wire       we,
    input  wire [3:0] addr,
    input  wire [7:0] din,
    output reg  [7:0] dout
);
    reg [7:0] mem [0:15];
    integer i;

    initial for (i = 0; i < 16; i = i + 1) mem[i] = 8'h00;

    always @(posedge clk) begin
        if (we) mem[addr] <= din;
        dout <= mem[addr];          // read-first: returns old data on a simultaneous write
    end
endmodule
