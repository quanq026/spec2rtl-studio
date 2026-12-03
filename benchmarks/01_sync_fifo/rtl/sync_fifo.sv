module sync_fifo (
  input  logic       clk,
  input  logic       rst_n,
  input  logic       wr_en,
  input  logic [7:0] din,
  input  logic       rd_en,
  output logic [7:0] dout,
  output logic       full,
  output logic       empty,
  output logic [4:0] count
);
  logic [7:0] mem [0:15];
  logic [4:0] wr_ptr, rd_ptr;
  assign empty = (wr_ptr == rd_ptr);
  assign full  = (wr_ptr[4] != rd_ptr[4]) && (wr_ptr[3:0] == rd_ptr[3:0]);
  assign count = wr_ptr - rd_ptr;
  always_ff @(posedge clk) begin
    if (!rst_n) begin
      wr_ptr <= 5'd0; rd_ptr <= 5'd0; dout <= 8'h00;
    end else begin
      if (wr_en && !full)  begin mem[wr_ptr[3:0]] <= din; wr_ptr <= wr_ptr + 5'd1; end
      if (rd_en && !empty) begin dout <= mem[rd_ptr[3:0]]; rd_ptr <= rd_ptr + 5'd1; end
    end
  end
endmodule
