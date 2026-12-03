`timescale 1ns/1ps
module tb_sync_fifo;
  logic clk = 1'b0, rst_n = 1'b0, wr_en = 1'b0, rd_en = 1'b0;
  logic [7:0] din = 8'h00, dout;
  logic full, empty;
  logic [4:0] count;
  logic tb_fail = 1'b0;
  sync_fifo dut (.*);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("sim.vcd");
    $dumpvars(0, tb_sync_fifo);
    @(posedge clk); #1;
    rst_n = 1'b1; wr_en = 1'b1; din = 8'h11; @(posedge clk); #1;
    din = 8'h22; @(posedge clk); #1;
    rd_en = 1'b1; din = 8'h33; @(posedge clk); #1;
    if (dout !== 8'h11 || count !== 5'd2) begin tb_fail = 1'b1; $fatal(1, "mismatch 1"); end
    wr_en = 1'b0; @(posedge clk); #1;
    if (dout !== 8'h22) begin tb_fail = 1'b1; $fatal(1, "mismatch 2"); end
    @(posedge clk); #1;
    if (dout !== 8'h33 || !empty) begin tb_fail = 1'b1; $fatal(1, "mismatch 3"); end
    $display("PASS sync_fifo 16-entry");
    $finish;
  end
endmodule
