module mix_columns (
    input  wire [127:0] state_in,
    output reg  [127:0] state_out
);
    function automatic [7:0] xtime;
        input [7:0] x;
        begin
            xtime = {x[6:0], 1'b0} ^ (x[7] ? 8'h1b : 8'h00);
        end
    endfunction

    function automatic [31:0] mix_column;
        input [31:0] col;
        reg [7:0] s0, s1, s2, s3;
        reg [7:0] y0, y1, y2, y3;
        begin
            s0 = col[31:24];
            s1 = col[23:16];
            s2 = col[15:8];
            s3 = col[7:0];
            y0 = xtime(s0) ^ xtime(s1) ^ s1 ^ s2 ^ s3;
            y1 = s0 ^ xtime(s1) ^ xtime(s2) ^ s2 ^ s3;
            y2 = s0 ^ s1 ^ xtime(s2) ^ xtime(s3) ^ s3;
            y3 = xtime(s0) ^ s0 ^ s1 ^ s2 ^ xtime(s3);
            mix_column = {y0, y1, y2, y3};
        end
    endfunction

    always @* begin
        state_out = 128'b0;
        state_out[127:96] = mix_column(state_in[127:96]);
        state_out[95:64]  = mix_column(state_in[95:64]);
        state_out[63:32]  = mix_column(state_in[63:32]);
        state_out[31:0]   = mix_column(state_in[31:0]);
    end
endmodule
