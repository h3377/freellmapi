`timescale 1ns/1ps
module regfile_4x8_tb;
    reg        clk = 0;
    reg        we = 0;
    reg  [1:0] waddr = 0, raddr1 = 0, raddr2 = 0;
    reg  [7:0] wdata = 0;
    wire [7:0] rdata1, rdata2;
    integer errors = 0;

    regfile_4x8 dut (.clk(clk), .we(we), .waddr(waddr), .wdata(wdata),
                     .raddr1(raddr1), .raddr2(raddr2),
                     .rdata1(rdata1), .rdata2(rdata2));

    always #5 clk = ~clk;

    task write_reg(input [1:0] a, input [7:0] d);
        begin
            @(negedge clk); we = 1; waddr = a; wdata = d;
            @(negedge clk); we = 0;
        end
    endtask

    task check(input [7:0] e1, input [7:0] e2);
        begin
            #1;
            if (rdata1 !== e1 || rdata2 !== e2) begin
                errors = errors + 1;
                $display("FAIL: r1[%0d]=%h (exp %h)  r2[%0d]=%h (exp %h)",
                         raddr1, rdata1, e1, raddr2, rdata2, e2);
            end else
                $display("PASS: r1[%0d]=%h  r2[%0d]=%h", raddr1, rdata1, raddr2, rdata2);
        end
    endtask

    initial begin
        $dumpfile("regfile_4x8_tb.vcd"); $dumpvars(0, regfile_4x8_tb);

        // write distinct values to two registers
        write_reg(2'd1, 8'hA5);
        write_reg(2'd2, 8'h3C);

        // read both back simultaneously on the two ports
        raddr1 = 2'd1; raddr2 = 2'd2; check(8'hA5, 8'h3C);
        // swap ports
        raddr1 = 2'd2; raddr2 = 2'd1; check(8'h3C, 8'hA5);
        // both ports reading the same register
        raddr1 = 2'd1; raddr2 = 2'd1; check(8'hA5, 8'hA5);
        // unwritten register stays 0
        raddr1 = 2'd0; raddr2 = 2'd3; check(8'h00, 8'h00);

        // write-enable low must not modify a register
        @(negedge clk); we = 0; waddr = 2'd1; wdata = 8'hFF;
        @(negedge clk);
        raddr1 = 2'd1; raddr2 = 2'd2; check(8'hA5, 8'h3C);

        // overwrite
        write_reg(2'd1, 8'h77);
        raddr1 = 2'd1; raddr2 = 2'd2; check(8'h77, 8'h3C);

        if (errors == 0) $display("REGFILE TEST PASSED");
        else             $display("REGFILE TEST FAILED: %0d errors", errors);
        $finish;
    end
endmodule
