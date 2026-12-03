`timescale 1ns/1ps
module tb_shift_rows;
    reg [127:0] state_in;
    wire [127:0] state_out;
    reg tb_fail;
    integer checks;
    shift_rows dut (.state_in(state_in), .state_out(state_out));

    task check;
        input [127:0] stimulus;
        input [127:0] expected;
        begin
            state_in = stimulus;
            #1;
            checks = checks + 1;
            if (state_out !== expected) begin
                tb_fail = 1'b1;
                $display("FAIL shift_rows check %0d got=%032h expected=%032h", checks, state_out, expected);
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_shift_rows);
        state_in = 0; tb_fail = 0; checks = 0;
        check(128'h00000000000000000000000000000000, 128'h00000000000000000000000000000000);
        check(128'hffffffffffffffffffffffffffffffff, 128'hffffffffffffffffffffffffffffffff);
        check(128'h000102030405060708090a0b0c0d0e0f, 128'h00050a0f04090e03080d02070c01060b);
        check(128'haa55aa55aa55aa55aa55aa55aa55aa55, 128'haa55aa55aa55aa55aa55aa55aa55aa55);
        check(128'h01000000000000000000000000000000, 128'h01000000000000000000000000000000);
        check(128'h00000000000100000000000000000000, 128'h00010000000000000000000000000000);
        check(128'h00000000000000000000010000000000, 128'h00000100000000000000000000000000);
        check(128'h00000000000000000000000000000001, 128'h00000001000000000000000000000000);
        check(128'h93ae7353e6d36708ff620320b4877456, 128'h93d30356e6627453ff877308b4ae6720);
        check(128'h886b3b2f08bf722ca0b107940e99f339, 128'h88bf073908b1f32fa0993b2c0e6b7294);
        check(128'hb67fc24bd9e20ae565d8c6d45a3f34cc, 128'hb6e2c6ccd9d8344b653fc2e55a7f0ad4);
        check(128'hb906650dd39b4010ccfecdc315a1dfb1, 128'hb99bcdb1d3fedf0dcca16510150640c3);
        if (tb_fail !== 1'b0) begin
            tb_fail = 1'b1;
            $fatal(1, "shift_rows failed after %0d checks", checks);
        end
        $display("PASS shift_rows: %0d vectors", checks);
        $finish;
    end
endmodule
