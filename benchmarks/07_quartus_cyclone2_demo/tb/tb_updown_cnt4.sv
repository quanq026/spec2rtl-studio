`timescale 1ns/1ps
module tb_updown_cnt4;
  reg        clk = 1'b0;
  reg        rst_n;
  reg        en;
  reg        up_dn;
  reg        load;
  reg  [3:0] d;
  wire [3:0] q;
  wire       tc;
  reg        tb_fail = 1'b0;

  updown_cnt4 dut (
    .clk(clk),
    .rst_n(rst_n),
    .en(en),
    .up_dn(up_dn),
    .load(load),
    .d(d),
    .q(q),
    .tc(tc)
  );

  always #10 clk = ~clk;

  task automatic check_step(
    input reg       v_rst_n,
    input reg       v_en,
    input reg       v_up_dn,
    input reg       v_load,
    input reg [3:0] v_d,
    input reg       exp_tc,
    input reg [3:0] exp_q_after,
    input integer   cyc
  );
    begin
      rst_n = v_rst_n;
      en    = v_en;
      up_dn = v_up_dn;
      load  = v_load;
      d     = v_d;
      #1;
      if (tc !== exp_tc) begin
        tb_fail = 1'b1;
        $display("FAIL cycle %0d tc=%b exp=%b (q=%0d)", cyc, tc, exp_tc, q);
        $fatal(1, "tc mismatch");
      end
      @(posedge clk);
      #1;
      if (q !== exp_q_after) begin
        tb_fail = 1'b1;
        $display("FAIL cycle %0d q=%0d exp=%0d", cyc, q, exp_q_after);
        $fatal(1, "q mismatch");
      end
    end
  endtask

  initial begin
    $dumpfile("sim.vcd");
    $dumpvars(0, tb_updown_cnt4);
    rst_n = 1'b0; en = 1'b0; up_dn = 1'b1; load = 1'b0; d = 4'd0;
    check_step(1'b0, 1'b0, 1'b1, 1'b0, 4'd0,  1'b0, 4'd0,  0);
    check_step(1'b0, 1'b1, 1'b1, 1'b0, 4'd5,  1'b0, 4'd0,  1);
    check_step(1'b1, 1'b1, 1'b1, 1'b1, 4'd13, 1'b0, 4'd13, 2);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b0, 4'd14, 3);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b0, 4'd15, 4);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b1, 4'd0,  5);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b0, 4'd1,  6);
    check_step(1'b1, 1'b0, 1'b1, 1'b0, 4'd7,  1'b0, 4'd1,  7);
    check_step(1'b1, 1'b1, 1'b0, 1'b0, 4'd0,  1'b0, 4'd0,  8);
    check_step(1'b1, 1'b1, 1'b0, 1'b0, 4'd0,  1'b1, 4'd15, 9);
    check_step(1'b1, 1'b1, 1'b0, 1'b0, 4'd0,  1'b0, 4'd14, 10);
    check_step(1'b1, 1'b1, 1'b1, 1'b1, 4'd3,  1'b0, 4'd3,  11);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b0, 4'd4,  12);
    check_step(1'b1, 1'b1, 1'b1, 1'b0, 4'd0,  1'b0, 4'd5,  13);
    check_step(1'b1, 1'b0, 1'b0, 1'b0, 4'd0,  1'b0, 4'd5,  14);
    check_step(1'b0, 1'b1, 1'b1, 1'b1, 4'd9,  1'b0, 4'd0,  15);
    $display("PASS all 16 vectors (tb_fail=%b)", tb_fail);
    $finish;
  end
endmodule
