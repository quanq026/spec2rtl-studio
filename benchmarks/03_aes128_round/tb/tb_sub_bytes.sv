`timescale 1ns/1ps
module tb_sub_bytes;
    reg [127:0] state_in;
    wire [127:0] state_out;
    reg tb_fail;
    integer checks;
    sub_bytes dut (.state_in(state_in), .state_out(state_out));

    task check;
        input [127:0] stimulus;
        input [127:0] expected;
        begin
            state_in = stimulus;
            #1;
            checks = checks + 1;
            if (state_out !== expected) begin
                tb_fail = 1'b1;
                $display("FAIL sub_bytes check %0d got=%032h expected=%032h", checks, state_out, expected);
            end
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_sub_bytes);
        state_in = 0; tb_fail = 0; checks = 0;
        check(128'h000102030405060708090a0b0c0d0e0f, 128'h637c777bf26b6fc53001672bfed7ab76);
        check(128'h101112131415161718191a1b1c1d1e1f, 128'hca82c97dfa5947f0add4a2af9ca472c0);
        check(128'h202122232425262728292a2b2c2d2e2f, 128'hb7fd9326363ff7cc34a5e5f171d83115);
        check(128'h303132333435363738393a3b3c3d3e3f, 128'h04c723c31896059a071280e2eb27b275);
        check(128'h404142434445464748494a4b4c4d4e4f, 128'h09832c1a1b6e5aa0523bd6b329e32f84);
        check(128'h505152535455565758595a5b5c5d5e5f, 128'h53d100ed20fcb15b6acbbe394a4c58cf);
        check(128'h606162636465666768696a6b6c6d6e6f, 128'hd0efaafb434d338545f9027f503c9fa8);
        check(128'h707172737475767778797a7b7c7d7e7f, 128'h51a3408f929d38f5bcb6da2110fff3d2);
        check(128'h808182838485868788898a8b8c8d8e8f, 128'hcd0c13ec5f974417c4a77e3d645d1973);
        check(128'h909192939495969798999a9b9c9d9e9f, 128'h60814fdc222a908846eeb814de5e0bdb);
        check(128'ha0a1a2a3a4a5a6a7a8a9aaabacadaeaf, 128'he0323a0a4906245cc2d3ac629195e479);
        check(128'hb0b1b2b3b4b5b6b7b8b9babbbcbdbebf, 128'he7c8376d8dd54ea96c56f4ea657aae08);
        check(128'hc0c1c2c3c4c5c6c7c8c9cacbcccdcecf, 128'hba78252e1ca6b4c6e8dd741f4bbd8b8a);
        check(128'hd0d1d2d3d4d5d6d7d8d9dadbdcdddedf, 128'h703eb5664803f60e613557b986c11d9e);
        check(128'he0e1e2e3e4e5e6e7e8e9eaebecedeeef, 128'he1f8981169d98e949b1e87e9ce5528df);
        check(128'hf0f1f2f3f4f5f6f7f8f9fafbfcfdfeff, 128'h8ca1890dbfe6426841992d0fb054bb16);
        check(128'h00000000000000000000000000000000, 128'h63636363636363636363636363636363);
        check(128'hffffffffffffffffffffffffffffffff, 128'h16161616161616161616161616161616);
        check(128'h00102030405060708090a0b0c0d0e0f0, 128'h63cab7040953d051cd60e0e7ba70e18c);
        check(128'h00000000000000000000000000000019, 128'h636363636363636363636363636363d4);
        if (tb_fail !== 1'b0) begin
            tb_fail = 1'b1;
            $fatal(1, "sub_bytes failed after %0d checks", checks);
        end
        $display("PASS sub_bytes: %0d vectors", checks);
        $finish;
    end
endmodule
