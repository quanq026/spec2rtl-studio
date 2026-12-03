`timescale 1ns/1ps

module tb_uart_rx;
    logic clk = 1'b0;
    logic rst_n = 1'b1;
    logic rx = 1'b1;
    logic tb_fail = 1'b0;

    wire [7:0] rx_data_8;
    wire       rx_valid_8;
    wire [7:0] rx_data_5;
    wire       rx_valid_5;

    integer vector_file;
    integer scan_result;
    integer line_result;
    integer clks_per_bit;
    integer input_rst_n;
    integer input_rx;
    integer expected_data;
    integer expected_valid;
    integer have_rst_n;
    integer have_rx;
    integer have_data;
    integer have_valid;
    integer vector_count;
    reg [8*512-1:0] line;

    always #5 clk = ~clk;

    uart_rx #(.CLKS_PER_BIT(8)) dut_cpb8 (
        .clk(clk), .rst_n(rst_n), .rx(rx),
        .rx_data(rx_data_8), .rx_valid(rx_valid_8)
    );

    uart_rx #(.CLKS_PER_BIT(5)) dut_cpb5 (
        .clk(clk), .rst_n(rst_n), .rx(rx),
        .rx_data(rx_data_5), .rx_valid(rx_valid_5)
    );

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_uart_rx);

        vector_file = $fopen(".spec2rtl/golden/uart_rx_vectors.json", "r");
        if (vector_file == 0) begin
            tb_fail = 1'b1;
            $fatal(1, "Could not open uart_rx golden vectors");
        end

        vector_count = 0;
        while (!$feof(vector_file)) begin
            line_result = $fgets(line, vector_file);
            if (line_result != 0 && $sscanf(line, " \"clks_per_bit\": %d,", clks_per_bit) == 1) begin
                have_rst_n = 0;
                have_rx = 0;
                have_data = 0;
                have_valid = 0;

                while (!(have_rst_n && have_rx && have_data && have_valid) && !$feof(vector_file)) begin
                    line_result = $fgets(line, vector_file);
                    if (line_result != 0) begin
                        if (!have_rst_n && $sscanf(line, " \"rst_n\": %d,", input_rst_n) == 1)
                            have_rst_n = 1;
                        if (!have_rx && $sscanf(line, " \"rx\": %d,", input_rx) == 1)
                            have_rx = 1;
                        if (!have_data && $sscanf(line, " \"rx_data\": %d,", expected_data) == 1)
                            have_data = 1;
                        if (!have_valid && $sscanf(line, " \"rx_valid\": %d", expected_valid) == 1)
                            have_valid = 1;
                    end
                end

                if (!(have_rst_n && have_rx && have_data && have_valid)) begin
                    tb_fail = 1'b1;
                    $fatal(1, "Malformed or truncated golden vector near vector %0d", vector_count);
                end

                @(negedge clk);
                rst_n = input_rst_n[0];
                rx = input_rx[0];
                @(posedge clk);
                #1;
                vector_count = vector_count + 1;

                if (clks_per_bit == 8) begin
                    if (rx_data_8 !== expected_data[7:0] || rx_valid_8 !== expected_valid[0]) begin
                        tb_fail = 1'b1;
                        $display("Mismatch vector=%0d CPB=8 expected data=%02x valid=%0d got data=%02x valid=%0d",
                                 vector_count-1, expected_data[7:0], expected_valid[0], rx_data_8, rx_valid_8);
                        $fatal(1, "uart_rx CPB=8 golden mismatch");
                    end
                end else if (clks_per_bit == 5) begin
                    if (rx_data_5 !== expected_data[7:0] || rx_valid_5 !== expected_valid[0]) begin
                        tb_fail = 1'b1;
                        $display("Mismatch vector=%0d CPB=5 expected data=%02x valid=%0d got data=%02x valid=%0d",
                                 vector_count-1, expected_data[7:0], expected_valid[0], rx_data_5, rx_valid_5);
                        $fatal(1, "uart_rx CPB=5 golden mismatch");
                    end
                end else begin
                    tb_fail = 1'b1;
                    $fatal(1, "Unsupported CLKS_PER_BIT %0d in golden vector", clks_per_bit);
                end
            end
        end

        $fclose(vector_file);
        if (vector_count != 858) begin
            tb_fail = 1'b1;
            $fatal(1, "Expected 858 vectors, parsed %0d", vector_count);
        end
        $display("PASS: checked %0d uart_rx golden vectors", vector_count);
        $finish;
    end
endmodule
