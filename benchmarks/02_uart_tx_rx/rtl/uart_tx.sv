module uart_tx #(
    parameter integer CLKS_PER_BIT = 8
) (
    input  logic       clk,
    input  logic       rst_n,
    input  logic       tx_start,
    input  logic [7:0] tx_data,
    output logic       tx,
    output logic       tx_busy,
    output logic       tx_done
);

    localparam integer COUNT_W = (CLKS_PER_BIT > 1) ? $clog2(CLKS_PER_BIT) : 1;
    localparam [1:0] IDLE  = 2'd0;
    localparam [1:0] START = 2'd1;
    localparam [1:0] DATA  = 2'd2;
    localparam [1:0] STOP  = 2'd3;

    logic [1:0] state;
    logic [COUNT_W-1:0] phase_count;
    localparam integer LAST_PHASE_INT = CLKS_PER_BIT - 1;
    localparam [COUNT_W-1:0] LAST_PHASE = LAST_PHASE_INT[COUNT_W-1:0];
    logic [2:0] bit_index;
    logic [7:0] shift_reg;

    always_ff @(posedge clk) begin
        if (!rst_n) begin
            state       <= IDLE;
            phase_count <= '0;
            bit_index   <= '0;
            shift_reg   <= '0;
            tx_done     <= 1'b0;
        end else begin
            tx_done <= 1'b0;
            case (state)
                IDLE: begin
                    phase_count <= '0;
                    bit_index   <= '0;
                    if (tx_start) begin
                        shift_reg <= tx_data;
                        state     <= START;
                    end
                end
                START: begin
                    if (phase_count == LAST_PHASE) begin
                        phase_count <= '0;
                        bit_index   <= '0;
                        state       <= DATA;
                    end else begin
                        phase_count <= phase_count + 1'b1;
                    end
                end
                DATA: begin
                    if (phase_count == LAST_PHASE) begin
                        phase_count <= '0;
                        if (bit_index == 3'd7) begin
                            state <= STOP;
                        end else begin
                            bit_index <= bit_index + 1'b1;
                        end
                    end else begin
                        phase_count <= phase_count + 1'b1;
                    end
                end
                STOP: begin
                    if (phase_count == LAST_PHASE) begin
                        phase_count <= '0;
                        state       <= IDLE;
                        tx_done     <= 1'b1;
                    end else begin
                        phase_count <= phase_count + 1'b1;
                    end
                end
                default: begin
                    state       <= IDLE;
                    phase_count <= '0;
                    bit_index   <= '0;
                end
            endcase
        end
    end

    always_comb begin
        tx      = 1'b1;
        tx_busy = 1'b0;
        case (state)
            IDLE: begin
                tx      = 1'b1;
                tx_busy = 1'b0;
            end
            START: begin
                tx      = 1'b0;
                tx_busy = 1'b1;
            end
            DATA: begin
                tx      = shift_reg[bit_index];
                tx_busy = 1'b1;
            end
            STOP: begin
                tx      = 1'b1;
                tx_busy = 1'b1;
            end
            default: begin
                tx      = 1'b1;
                tx_busy = 1'b0;
            end
        endcase
    end

endmodule
