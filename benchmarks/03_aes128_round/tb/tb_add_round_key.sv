`timescale 1ns/1ps
module tb_add_round_key;
    reg [127:0] state_in;
    reg [127:0] round_key;
    wire [127:0] state_out;
    reg tb_fail;
    integer checks;
    add_round_key dut (.state_in(state_in), .round_key(round_key), .state_out(state_out));

    task check;
        input [127:0] stimulus;
        input [127:0] key;
        input [127:0] expected;
        begin
            state_in = stimulus;
            round_key = key;
            #1;
            checks = checks + 1;
            if (state_out !== expected) begin
                tb_fail = 1'b1;
                $display("FAIL add_round_key check %0d got=%032h expected=%032h", checks, state_out, expected);
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_add_round_key);
        state_in = 0; round_key = 0; tb_fail = 0; checks = 0;
        check(128'h00000000000000000000000000000000, 128'h00000000000000000000000000000000, 128'h00000000000000000000000000000000);
        check(128'h00000000000000000000000000000000, 128'hffffffffffffffffffffffffffffffff, 128'hffffffffffffffffffffffffffffffff);
        check(128'hffffffffffffffffffffffffffffffff, 128'h00000000000000000000000000000000, 128'hffffffffffffffffffffffffffffffff);
        check(128'h0123456789abcdeffedcba9876543210, 128'h0123456789abcdeffedcba9876543210, 128'h00000000000000000000000000000000);
        check(128'h00000000000000000000000000000001, 128'h00000000000000000000000000000000, 128'h00000000000000000000000000000001);
        check(128'h00000000000000000000000000000000, 128'h80000000000000000000000000000000, 128'h80000000000000000000000000000000);
        check(128'h00112233445566778899aabbccddeeff, 128'hffeeddccbbaa99887766554433221100, 128'hffffffffffffffffffffffffffffffff);
        check(128'h63fb33d7fa6561b045d16404066450cf, 128'h382485a6043c1f5e36694e1ff7821595, 128'h5bdfb671fe597eee73b82a1bf1e6455a);
        check(128'hcff46a0d3cd6a8a7ea4bff25d3262316, 128'h1a8e85ed6bf2886da451be7900b4f411, 128'hd57aefe0572420ca4e1a415cd392d707);
        check(128'h7f6268fa4699af39d72c5c3b7b6df79b, 128'h7c0ad130a69ad8f92051bf030a719a11, 128'h0368b9cae00377c0f77de338711c6d8a);
        if (tb_fail !== 1'b0) begin
            tb_fail = 1'b1;
            $fatal(1, "add_round_key failed after %0d checks", checks);
        end
        $display("PASS add_round_key: %0d vectors", checks);
        $finish;
    end
endmodule
