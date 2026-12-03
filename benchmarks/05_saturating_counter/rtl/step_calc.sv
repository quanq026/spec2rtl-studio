module step_calc (
    input  logic [3:0] count_cur,
    input  logic       up,
    input  logic       down,
    output logic [3:0] count_next
);
    always_comb begin
        if (up && !down) begin
            if (count_cur == 4'hF)
                count_next = 4'hF;
            else
                count_next = count_cur + 4'd1;
        end else if (!up && down) begin
            if (count_cur == 4'h0)
                count_next = 4'h0;
            else
                count_next = count_cur - 4'd1;
        end else begin
            count_next = count_cur;
        end
    end
endmodule
