`timescale 1ns/1ps

module tb_uart_tx;
    logic clk = 1'b0;
    logic rst_n;
    logic tx_start;
    logic [7:0] tx_data;
    logic tx;
    logic tx_busy;
    logic tx_done;
    logic tb_fail = 1'b0;

    uart_tx #(.CLKS_PER_BIT(8)) dut (
        .clk(clk),
        .rst_n(rst_n),
        .tx_start(tx_start),
        .tx_data(tx_data),
        .tx(tx),
        .tx_busy(tx_busy),
        .tx_done(tx_done)
    );

    always #5 clk = ~clk;

    integer ref_state = 0;
    integer ref_phase = 0;
    integer ref_bit = 0;
    reg [7:0] ref_shift = 8'h00;
    reg ref_tx_done = 1'b0;
    reg ref_tx;
    reg ref_tx_busy;
    integer cycle;
    integer frame_cycle;

    task automatic drive_vector(input integer vector_cycle);
        integer i;
        begin
            rst_n = 1'b1;
            tx_start = 1'b0;
            tx_data = 8'h00;
            if (vector_cycle == 0) begin
                rst_n = 1'b0;
            end else if (vector_cycle == 1) begin
                // Idle cycle after reset.
            end else if (vector_cycle == 2) begin
                tx_start = 1'b1;
                tx_data = 8'h96;
            end else if (vector_cycle == 3) begin
                // Candidate frame continues without another request.
            end else if (vector_cycle == 4) begin
                tx_data = 8'hff;
            end else if (vector_cycle == 5) begin
                rst_n = 1'b0;
            end else if (vector_cycle == 6) begin
                // Idle after synchronous abort.
            end else if (vector_cycle == 7) begin
                tx_start = 1'b1;
                tx_data = 8'ha5;
            end else if ((vector_cycle >= 8) && (vector_cycle <= 87)) begin
                i = vector_cycle - 7;
                tx_start = (i == 3) || (i == 17) || (i == 79) || (i == 80);
                tx_data = (8'h3c + i * 29) & 8'hff;
            end else if (vector_cycle == 88) begin
                tx_start = 1'b1;
                tx_data = 8'h5a;
            end else if ((vector_cycle >= 89) && (vector_cycle <= 168)) begin
                i = vector_cycle - 88;
                tx_start = (i == 2) || (i == 40);
                tx_data = (8'he1 ^ i) & 8'hff;
            end
            // Cycle 169 is the final idle vector.
        end
    endtask

    task automatic reference_step;
        begin
            if (!rst_n) begin
                ref_state = 0;
                ref_phase = 0;
                ref_bit = 0;
                ref_shift = 8'h00;
                ref_tx_done = 1'b0;
            end else begin
                ref_tx_done = 1'b0;
                case (ref_state)
                    0: begin
                        ref_phase = 0;
                        ref_bit = 0;
                        if (tx_start) begin
                            ref_shift = tx_data;
                            ref_state = 1;
                        end
                    end
                    1, 2: begin
                        if (ref_phase < 7) begin
                            ref_phase = ref_phase + 1;
                        end else begin
                            ref_phase = 0;
                            if (ref_state == 1) begin
                                ref_bit = 0;
                                ref_state = 2;
                            end else if (ref_bit < 7) begin
                                ref_bit = ref_bit + 1;
                            end else begin
                                ref_state = 3;
                            end
                        end
                    end
                    3: begin
                        if (ref_phase < 7) begin
                            ref_phase = ref_phase + 1;
                        end else begin
                            ref_phase = 0;
                            ref_state = 0;
                            ref_tx_done = 1'b1;
                        end
                    end
                    default: begin
                        ref_state = 0;
                        ref_phase = 0;
                        ref_bit = 0;
                    end
                endcase
            end

            case (ref_state)
                1: begin ref_tx = 1'b0; ref_tx_busy = 1'b1; end
                2: begin ref_tx = ref_shift[ref_bit]; ref_tx_busy = 1'b1; end
                3: begin ref_tx = 1'b1; ref_tx_busy = 1'b1; end
                default: begin ref_tx = 1'b1; ref_tx_busy = 1'b0; end
            endcase
        end
    endtask

    initial begin
        $dumpfile("sim.vcd");
        $dumpvars(0, tb_uart_tx);
        rst_n = 1'b0;
        tx_start = 1'b0;
        tx_data = 8'h00;

        for (cycle = 0; cycle < 170; cycle = cycle + 1) begin
            @(negedge clk);
            drive_vector(cycle);
            @(posedge clk);
            #1;
            reference_step();
            if ({tx, tx_busy, tx_done} !== {ref_tx, ref_tx_busy, ref_tx_done}) begin
                tb_fail = 1'b1;
                $display("Mismatch cycle=%0d input rst_n=%b tx_start=%b tx_data=%02x got=%b%b%b expected=%b%b%b",
                         cycle, rst_n, tx_start, tx_data, tx, tx_busy, tx_done,
                         ref_tx, ref_tx_busy, ref_tx_done);
                $fatal(1, "uart_tx golden-vector check failed");
            end
        end

        if (tb_fail !== 1'b0) begin
            $fatal(1, "tb_fail asserted");
        end
        $display("PASS: uart_tx matched 170 deterministic golden vectors");
        $finish;
    end
endmodule
