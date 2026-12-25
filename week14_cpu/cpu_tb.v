`timescale 1ns/1ps
module cpu_tb;
    reg clk = 0, rst = 1;
    wire halted;
    integer errors = 0, cycles = 0;

    cpu_top #(.PROGRAM("program.hex")) dut (.clk(clk), .rst(rst), .halted(halted));
    always #5 clk = ~clk;

    task expect_reg(input integer n, input [7:0] exp);
        reg [7:0] got;
        begin
            got = dut.rf.regs[n];
            if (got !== exp) begin errors = errors + 1; $display("FAIL: r%0d = %0d (expected %0d)", n, got, exp); end
            else $display("PASS: r%0d = %0d", n, got);
        end
    endtask

    initial begin
        $dumpfile("cpu_tb.vcd"); $dumpvars(0, cpu_tb);
        repeat (2) @(posedge clk);
        rst = 0;
        while (!halted && cycles < 200) begin @(posedge clk); cycles = cycles + 1; end
        #1;
        $display("Halted after %0d cycles, pc=%0d", cycles, dut.pc);
        expect_reg(0, 8'd0);   // counter
        expect_reg(1, 8'd15);  // sum 5+4+3+2+1
        expect_reg(2, 8'd1);
        expect_reg(3, 8'd0);
        if (errors == 0 && halted) $display("CPU TEST PASSED");
        else                       $display("CPU TEST FAILED");
        $finish;
    end
endmodule
