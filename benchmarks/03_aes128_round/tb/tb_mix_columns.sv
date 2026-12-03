`timescale 1ns/1ps
module tb_mix_columns;
    reg [127:0] state_in;
    wire [127:0] state_out;
    reg tb_fail;
    integer checks;
    mix_columns dut (.state_in(state_in), .state_out(state_out));

    task check;
        input [127:0] stimulus;
        input [127:0] expected;
        begin
            state_in = stimulus;
            #1;
            checks = checks + 1;
            if (state_out !== expected) begin
                tb_fail = 1'b1;
                $display("FAIL mix_columns check %0d got=%032h expected=%032h", checks, state_out, expected);
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_mix_columns);
        state_in = 0; tb_fail = 0; checks = 0;
        check(128'h00000000000000000000000000000000, 128'h00000000000000000000000000000000);
        check(128'hffffffffffffffffffffffffffffffff, 128'hffffffffffffffffffffffffffffffff);
        check(128'hd4bf5d30e0b452aeb84111f11e2798e5, 128'h046681e5e0cb199a48f8d37a2806264c);
        check(128'h000102030405060708090a0b0c0d0e0f, 128'h02070005060304010a0f080d0e0b0c09);
        check(128'hfffefdfcfbfaf9f8f7f6f5f4f3f2f1f0, 128'hfdf8fffaf9fcfbfef5f0f7f2f1f4f3f6);
        check(128'h80ff01807f0081fe1020304050607080, 128'h80e6e67e81197fe7304090a0f0804bfb);
        check(128'h010203040b0c0d0e80818283fdfefeff, 128'h0304090a010a0f0082878085f9fcfef9);
        check(128'hbb92ada3cb763c52d8339a533551f501, 128'hcecb96b4793133a83758317c6d9296f9);
        check(128'h04d97c2912703ea6a0814b8befe2e27e, 128'h2d005efb2c16ef2f03ef313c647350d6);
        check(128'hc0487822f7939290dc5161d102f67992, 128'h19fa1e2f59f7f038e00c27f6eeecabb6);
        check(128'h03d9b627f6e5e2ead4ffcb25e4c0a9da, 128'he74cc424cbf0e9c94752c919fb4518f1);
        if (tb_fail !== 1'b0) begin
            tb_fail = 1'b1;
            $fatal(1, "mix_columns failed after %0d checks", checks);
        end
        $display("PASS mix_columns: %0d vectors", checks);
        $finish;
    end
endmodule
