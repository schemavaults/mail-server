// The checks and dispatch behind every send request: POST /api/send and the
// MCP send_email tool both prepare and dispatch through these, so a send
// means the same thing whichever way it arrives.
export {
  MAX_RECIPIENTS_PER_SEND,
  prepareSend,
  type PreparedSend,
} from "./prepare-send";
export { dispatchPreparedSend } from "./dispatch-prepared-send";
