`timescale 1ns/1ps
module ram_16x8_tb;
    reg        clk = 0, we = 0;
    reg  [3:0] addr = 0;
    reg  [7:0] din = 0;
    wire [7:0] dout;
    integer errors = 0;

    ram_16x8 dut (.clk(clk), .we(we), .addr(addr), .din(din), .dout(dout));
    always #5 clk = ~clk;

    initial begin
        $dumpfile("ram_16x8_tb.vcd"); $dumpvars(0, ram_16x8_tb);

        // write 0xB7 to address 9
        @(negedge clk); we = 1; addr = 4'd9; din = 8'hB7;
        @(negedge clk); we = 0; din = 8'h00;

        // write 0x4E to address 3 (to show locations are independent)
        @(negedge clk); we = 1; addr = 4'd3; din = 8'h4E;
        @(negedge clk); we = 0;

        // read back address 9
        addr = 4'd9;
        @(negedge clk);
        if (dout !== 8'hB7) begin errors = errors + 1; $display("FAIL: mem[9]=%h exp B7", dout); end
        else $display("PASS: mem[9]=%h", dout);

        // read back address 3
        addr = 4'd3;
        @(negedge clk);
        if (dout !== 8'h4E) begin errors = errors + 1; $display("FAIL: mem[3]=%h exp 4E", dout); end
        else $display("PASS: mem[3]=%h", dout);

        if (errors == 0) $display("RAM TEST PASSED");
        else             $display("RAM TEST FAILED: %0d errors", errors);
        $finish;
    end
endmodule
