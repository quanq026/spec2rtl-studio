`timescale 1ns/1ps

module tb_sat_counter_top;
    logic       clk = 1'b0;
    logic       rst_n;
    logic       en;
    logic       up;
    logic       down;
    logic [3:0] count;
    logic       at_min;
    logic       at_max;
    logic       tb_fail = 1'b0;

    sat_counter_top dut (
        .clk(clk),
        .rst_n(rst_n),
        .en(en),
        .up(up),
        .down(down),
        .count(count),
        .at_min(at_min),
        .at_max(at_max)
    );

    always #5 clk = ~clk;

    task automatic check_cycle(
        input logic       rst_n_in,
        input logic       en_in,
        input logic       up_in,
        input logic       down_in,
        input logic [3:0] expected_count,
        input logic       expected_at_min,
        input logic       expected_at_max,
        input integer     cycle
    );
        begin
            @(negedge clk);
            rst_n = rst_n_in;
            en = en_in;
            up = up_in;
            down = down_in;
            @(posedge clk);
            #1;
            if ({count, at_min, at_max} !==
                {expected_count, expected_at_min, expected_at_max}) begin
                tb_fail = 1'b1;
                $display("FAIL cycle=%0d expected count=%0d at_min=%0b at_max=%0b got count=%0d at_min=%0b at_max=%0b",
                         cycle, expected_count, expected_at_min, expected_at_max,
                         count, at_min, at_max);
                $fatal(1, "sat_counter_top vector mismatch");
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_sat_counter_top);

        // Exact 21-cycle sequence from sat_counter_top_vectors.json.
        check_cycle(1'b0, 1'b0, 1'b0, 1'b0, 4'd0,  1'b1, 1'b0,  0);
        check_cycle(1'b1, 1'b1, 1'b0, 1'b1, 4'd0,  1'b1, 1'b0,  1);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd1,  1'b0, 1'b0,  2);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd2,  1'b0, 1'b0,  3);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b1, 4'd2,  1'b0, 1'b0,  4);
        check_cycle(1'b1, 1'b0, 1'b1, 1'b0, 4'd2,  1'b0, 1'b0,  5);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd3,  1'b0, 1'b0,  6);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd4,  1'b0, 1'b0,  7);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd5,  1'b0, 1'b0,  8);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd6,  1'b0, 1'b0,  9);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd7,  1'b0, 1'b0, 10);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd8,  1'b0, 1'b0, 11);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd9,  1'b0, 1'b0, 12);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd10, 1'b0, 1'b0, 13);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd11, 1'b0, 1'b0, 14);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd12, 1'b0, 1'b0, 15);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd13, 1'b0, 1'b0, 16);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd14, 1'b0, 1'b0, 17);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd15, 1'b0, 1'b1, 18);
        check_cycle(1'b1, 1'b1, 1'b1, 1'b0, 4'd15, 1'b0, 1'b1, 19);
        check_cycle(1'b1, 1'b1, 1'b0, 1'b1, 4'd14, 1'b0, 1'b0, 20);

        $display("PASS: all 21 sat_counter_top golden vectors");
        $finish;
    end

    initial begin
        #1000;
        tb_fail = 1'b1;
        $fatal(1, "sat_counter_top testbench timeout");
    end
endmodule
