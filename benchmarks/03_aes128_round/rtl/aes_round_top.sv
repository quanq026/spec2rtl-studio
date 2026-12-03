module aes_round_top (
    input  wire         clk,
    input  wire         rst_n,
    input  wire         valid_in,
    input  wire [127:0] state_in,
    input  wire [127:0] round_key,
    output reg          valid_out,
    output reg  [127:0] state_out
);
    wire [127:0] sub_bytes_result;
    wire [127:0] shift_rows_result;
    wire [127:0] mix_columns_result;
    wire [127:0] round_result;

    sub_bytes u_sub_bytes (
        .state_in(state_in),
        .state_out(sub_bytes_result)
    );

    shift_rows u_shift_rows (
        .state_in(sub_bytes_result),
        .state_out(shift_rows_result)
    );

    mix_columns u_mix_columns (
        .state_in(shift_rows_result),
        .state_out(mix_columns_result)
    );

    add_round_key u_add_round_key (
        .state_in(mix_columns_result),
        .round_key(round_key),
        .state_out(round_result)
    );

    always @(posedge clk) begin
        if (rst_n && valid_in) begin
            state_out <= round_result;
            valid_out <= 1'b1;
        end
    end
endmodule
