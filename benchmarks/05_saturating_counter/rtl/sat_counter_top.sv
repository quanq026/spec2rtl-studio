module sat_counter_top (
    input  logic       clk,
    input  logic       rst_n,
    input  logic       en,
    input  logic       up,
    input  logic       down,
    output logic [3:0] count,
    output logic       at_min,
    output logic       at_max
);
    logic [3:0] count_next;

    step_calc u_step_calc (
        .count_cur(count),
        .up(up),
        .down(down),
        .count_next(count_next)
    );

    always_ff @(posedge clk) begin
        if (!rst_n)
            count <= 4'd0;
        else if (en)
            count <= count_next;
    end

    assign at_min = (count == 4'd0);
    assign at_max = (count == 4'hF);
endmodule
