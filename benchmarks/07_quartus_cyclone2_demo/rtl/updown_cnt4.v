module updown_cnt4 (
  input  wire       clk,
  input  wire       rst_n,
  input  wire       en,
  input  wire       up_dn,
  input  wire       load,
  input  wire [3:0] d,
  output reg  [3:0] q,
  output reg        tc
);
  always @(posedge clk) begin
    if (!rst_n) begin
      q <= 4'd0;
    end else if (load) begin
      q <= d;
    end else if (en) begin
      q <= up_dn ? (q + 4'd1) : (q - 4'd1);
    end
  end

  always @(*) begin
    tc = 1'b0;
    if (en && !load) begin
      tc = up_dn ? (q == 4'd15) : (q == 4'd0);
    end
  end
endmodule
