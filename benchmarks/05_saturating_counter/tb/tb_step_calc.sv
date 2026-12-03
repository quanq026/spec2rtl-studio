`timescale 1ns/1ps

module tb_step_calc;
    logic [3:0] count_cur;
    logic       up;
    logic       down;
    logic [3:0] count_next;
    logic       tb_fail = 1'b0;

    step_calc dut (
        .count_cur(count_cur),
        .up(up),
        .down(down),
        .count_next(count_next)
    );

    task automatic check_vector(
        input logic [3:0] cur,
        input logic       up_in,
        input logic       down_in,
        input logic [3:0] expected
    );
        begin
            count_cur = cur;
            up = up_in;
            down = down_in;
            #1;
            if (count_next !== expected) begin
                tb_fail = 1'b1;
                $display("FAIL cur=%0d up=%0b down=%0b expected=%0d got=%0d",
                         cur, up_in, down_in, expected, count_next);
                $fatal(1, "step_calc vector mismatch");
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_step_calc);

        // Golden vectors from step_calc_vectors.json (cycles 0 through 11).
        check_vector(4'd0,  1'b0, 1'b0, 4'd0);
        check_vector(4'd0,  1'b0, 1'b1, 4'd0);
        check_vector(4'd0,  1'b1, 1'b0, 4'd1);
        check_vector(4'd0,  1'b1, 1'b1, 4'd0);
        check_vector(4'd7,  1'b0, 1'b0, 4'd7);
        check_vector(4'd7,  1'b0, 1'b1, 4'd6);
        check_vector(4'd7,  1'b1, 1'b0, 4'd8);
        check_vector(4'd7,  1'b1, 1'b1, 4'd7);
        check_vector(4'd15, 1'b0, 1'b0, 4'd15);
        check_vector(4'd15, 1'b0, 1'b1, 4'd14);
        check_vector(4'd15, 1'b1, 1'b0, 4'd15);
        check_vector(4'd15, 1'b1, 1'b1, 4'd15);

        $display("PASS: all 12 step_calc golden vectors");
        $finish;
    end
endmodule
