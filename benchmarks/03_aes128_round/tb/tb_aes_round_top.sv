`timescale 1ns/1ps
module tb_aes_round_top;
    reg clk = 1'b0;
    reg rst_n;
    reg valid_in;
    reg [127:0] state_in;
    reg [127:0] round_key;
    wire valid_out;
    wire [127:0] state_out;
    reg tb_fail;
    reg [127:0] vector_state [0:7];
    reg [127:0] vector_key [0:7];
    reg [127:0] vector_expected [0:7];
    integer i;

    aes_round_top dut (
        .clk(clk), .rst_n(rst_n), .valid_in(valid_in),
        .state_in(state_in), .round_key(round_key),
        .valid_out(valid_out), .state_out(state_out)
    );
    always #5 clk = ~clk;

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_aes_round_top);
        tb_fail = 1'b0;
        rst_n = 1'b0;
        valid_in = 1'b0;
        state_in = 128'b0;
        round_key = 128'b0;
        vector_state[0]=128'h193de3bea0f4e22b9ac68d2ae9f84808; vector_key[0]=128'ha0fafe1788542cb123a339392a6c7605; vector_expected[0]=128'ha49c7ff2689f352b6b5bea43026a5049;
        vector_state[1]=128'h985501be1c1e6dafa4d98539b08f68f5; vector_key[1]=128'h4f2dff8a7bff931684cd885b1184c57f; vector_expected[1]=128'h24cbcf72ec68599e869fc17df5d690a9;
        vector_state[2]=128'h8d01ba4c10e2f0cbee881e8c174de3be; vector_key[2]=128'h2a282b33df70628bdb9f7deb31ab3feb; vector_expected[2]=128'hff66e3793f3335495e7264baa6481cd8;
        vector_state[3]=128'h22ffcfaaf873d3bc2813f0c834037298; vector_key[3]=128'h06d5c311f2580864b713c69bf200cf54; vector_expected[3]=128'h7b8a16301b8f5bd9bd3129fc76762ec7;
        vector_state[4]=128'h855e76a4b1cef681751d751300627a08; vector_key[4]=128'h5e4b9fa1c064c91d868ba326701e886b; vector_expected[4]=128'h405df2752fc3d1b2761df0106176b02e;
        vector_state[5]=128'h9ebaa3a9ca8a6efd8b836657a6b97ab6; vector_key[5]=128'hd7e3964eb4e6d42d5872e65c0e7e4187; vector_expected[5]=128'h3e0f57827af78d3a86a965ef85485936;
        vector_state[6]=128'h096f88d50e0d346452396b0a44e17c7d; vector_key[6]=128'h85e8675dbf61948243609b52164b1f7f; vector_expected[6]=128'h65225513d7dd0860d79f35e8bc54352c;
        vector_state[7]=128'h3032e933d223855486423d6aece7dd7a; vector_key[7]=128'h4667e5c99a745a16c04926a8c1d273d5; vector_expected[7]=128'hd99cfc6b9d0204a2d13caaaeb6faad2c;

        @(negedge clk);
        rst_n = 1'b1;
        for (i = 0; i < 8; i = i + 1) begin
            state_in = vector_state[i];
            round_key = vector_key[i];
            valid_in = 1'b1;
            @(posedge clk);
            #1;
            if (valid_out !== 1'b1 || state_out !== vector_expected[i]) begin
                tb_fail = 1'b1;
                $display("aes_round_top vector %0d: valid=%b state=%032h expected=%032h", i, valid_out, state_out, vector_expected[i]);
                $fatal(1, "aes_round_top mismatch");
            end
            @(negedge clk);
        end
        $display("aes_round_top PASS: 8 vectors");
        $finish;
    end
endmodule
