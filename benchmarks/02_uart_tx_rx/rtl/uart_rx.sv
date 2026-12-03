module uart_rx #(
    parameter integer CLKS_PER_BIT = 8
) (
    input  logic       clk,
    input  logic       rst_n,
    input  logic       rx,
    output logic [7:0] rx_data,
    output logic       rx_valid
);

    localparam integer HALF = CLKS_PER_BIT / 2;

    localparam [1:0] IDLE        = 2'd0;
    localparam [1:0] START_CHECK = 2'd1;
    localparam [1:0] DATA        = 2'd2;
    localparam [1:0] STOP_CHECK  = 2'd3;

    logic rx_sync1;
    logic rx_sync2;
    logic rx_sync2_prev;
    reg [1:0] state;
    logic [31:0] frame_offset;
    logic [2:0] bit_index;
    logic [7:0] frame_data;

    always_ff @(posedge clk) begin
        if (!rst_n) begin
            rx_sync1       <= 1'b1;
            rx_sync2       <= 1'b1;
            rx_sync2_prev <= 1'b1;
            state          <= IDLE;
            frame_offset   <= '0;
            bit_index      <= '0;
            frame_data     <= '0;
            rx_data        <= '0;
            rx_valid       <= 1'b0;
        end else begin
            rx_sync1       <= rx;
            rx_sync2       <= rx_sync1;
            rx_sync2_prev <= rx_sync2;
            rx_valid       <= 1'b0;

            case (state)
                IDLE: begin
                    if (rx_sync2_prev && !rx_sync2) begin
                        frame_offset <= '0;
                        state        <= START_CHECK;
                    end
                end

                START_CHECK: begin
                    if (frame_offset == HALF - 1) begin
                        frame_offset <= frame_offset + 1'b1;
                        if (!rx_sync2) begin
                            bit_index <= '0;
                            state     <= DATA;
                        end else begin
                            frame_offset <= '0;
                            state        <= IDLE;
                        end
                    end else begin
                        frame_offset <= frame_offset + 1'b1;
                    end
                end

                DATA: begin
                    if (frame_offset == CLKS_PER_BIT + HALF + bit_index * CLKS_PER_BIT - 1) begin
                        frame_offset             <= frame_offset + 1'b1;
                        frame_data[bit_index]    <= rx_sync2;
                        if (bit_index == 3'd7) begin
                            state <= STOP_CHECK;
                        end else begin
                            bit_index <= bit_index + 1'b1;
                        end
                    end else begin
                        frame_offset <= frame_offset + 1'b1;
                    end
                end

                STOP_CHECK: begin
                    if (frame_offset == 9 * CLKS_PER_BIT + HALF - 1) begin
                        frame_offset <= '0;
                        state        <= IDLE;
                        if (rx_sync2) begin
                            rx_data  <= frame_data;
                            rx_valid <= 1'b1;
                        end
                    end else begin
                        frame_offset <= frame_offset + 1'b1;
                    end
                end

                default: begin
                    state        <= IDLE;
                    frame_offset <= '0;
                end
            endcase
        end
    end

endmodule
