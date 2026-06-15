import { useCopilotStore } from '../store/copilotStore';

export const useGroqStream = () => {
  const sendMessage = useCopilotStore((state) => state.sendMessage);
  const messages = useCopilotStore((state) => state.messages);
  const isStreaming = useCopilotStore((state) => state.isStreaming);
  const clearHistory = useCopilotStore((state) => state.clearHistory);
  const error = useCopilotStore((state) => state.error);

  return {
    sendMessage,
    messages,
    isStreaming,
    clearHistory,
    error
  };
};
export default useGroqStream;
