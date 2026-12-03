`timescale 1ns/1ps
module tb_uart_top;
    localparam integer MAX_VECTORS = 1024;

    logic clk = 1'b0;
    logic rst_n = 1'b0;
    logic tx_start = 1'b0;
    logic [7:0] tx_data = 8'd0;
    wire tx;
    wire tx_busy;
    wire tx_done;
    wire [7:0] rx_data;
    wire rx_valid;
    logic tb_fail = 1'b0;

    integer vec_rst_n [0:MAX_VECTORS-1];
    integer vec_tx_start [0:MAX_VECTORS-1];
    integer vec_tx_data [0:MAX_VECTORS-1];
    integer exp_tx [0:MAX_VECTORS-1];
    integer exp_tx_busy [0:MAX_VECTORS-1];
    integer exp_tx_done [0:MAX_VECTORS-1];
    integer exp_rx_data [0:MAX_VECTORS-1];
    integer exp_rx_valid [0:MAX_VECTORS-1];

    integer fd;
    integer value;
    integer vector_index;
    integer vector_count;
    integer i;
    reg [8*512-1:0] line;

    always #5 clk = ~clk;

    uart_top #(.CLKS_PER_BIT(8)) dut (
        .clk(clk),
        .rst_n(rst_n),
        .tx_start(tx_start),
        .tx_data(tx_data),
        .tx(tx),
        .tx_busy(tx_busy),
        .tx_done(tx_done),
        .rx_data(rx_data),
        .rx_valid(rx_valid)
    );

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_uart_top);

        fd = $fopen(".spec2rtl/golden/uart_top_vectors.json", "r");
        if (fd == 0) begin
            tb_fail = 1'b1;
            #1 $fatal(1, "Could not open top golden vectors");
        end

        vector_count = 0;
        vector_index = 0;
        while ($fgets(line, fd)) begin
            if ($sscanf(line, " \"cycle\": %d,", value) == 1) begin
                vector_index = value;
                if (vector_index >= MAX_VECTORS) begin
                    tb_fail = 1'b1;
                    #1 $fatal(1, "Too many vectors");
                end
                if (vector_count < vector_index + 1)
                    vector_count = vector_index + 1;
            end else if ($sscanf(line, " \"rst_n\": %d,", value) == 1) begin
                vec_rst_n[vector_index] = value;
            end else if ($sscanf(line, " \"tx_start\": %d,", value) == 1) begin
                vec_tx_start[vector_index] = value;
            end else if ($sscanf(line, " \"tx_data\": %d,", value) == 1) begin
                vec_tx_data[vector_index] = value;
            end else if ($sscanf(line, " \"tx\": %d,", value) == 1) begin
                exp_tx[vector_index] = value;
            end else if ($sscanf(line, " \"tx_busy\": %d,", value) == 1) begin
                exp_tx_busy[vector_index] = value;
            end else if ($sscanf(line, " \"tx_done\": %d,", value) == 1) begin
                exp_tx_done[vector_index] = value;
            end else if ($sscanf(line, " \"rx_data\": %d,", value) == 1) begin
                exp_rx_data[vector_index] = value;
            end else if ($sscanf(line, " \"rx_valid\": %d", value) == 1) begin
                exp_rx_valid[vector_index] = value;
            end
        end
        $fclose(fd);

        if (vector_count != 652) begin
            tb_fail = 1'b1;
            #1 $fatal(1, "Expected 652 top vectors, parsed %0d", vector_count);
        end

        rst_n = vec_rst_n[0];
        tx_start = vec_tx_start[0];
        tx_data = vec_tx_data[0];
        for (i = 0; i < vector_count; i = i + 1) begin
            if (i != 0) begin
                @(negedge clk);
                rst_n = vec_rst_n[i];
                tx_start = vec_tx_start[i];
                tx_data = vec_tx_data[i];
            end
            @(posedge clk);
            #1;
            if ({tx, tx_busy, tx_done, rx_data, rx_valid} !==
                {exp_tx[i][0], exp_tx_busy[i][0], exp_tx_done[i][0],
                 exp_rx_data[i][7:0], exp_rx_valid[i][0]}) begin
                tb_fail = 1'b1;
                #1 $fatal(1,
                    "MISMATCH cycle=%0d expected=%h%h%h%h%h got=%h%h%h%h%h",
                    i, exp_tx[i], exp_tx_busy[i], exp_tx_done[i], exp_rx_data[i], exp_rx_valid[i],
                    tx, tx_busy, tx_done, rx_data, rx_valid);
            end
        end

        $display("PASS all %0d uart_top golden vectors; 79-cycle loopback latency verified", vector_count);
        $finish;
    end

    initial begin
        #500000;
        tb_fail = 1'b1;
        #1 $fatal(1, "TIMEOUT watchdog triggered");
    end
endmodule
