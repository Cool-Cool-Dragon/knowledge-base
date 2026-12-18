import { FC, lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  IconButton,
  Modal,
  useCopyToClipboard,
  TextLink,
  SpotlightTarget,
} from '@neo4j-ndl/react';
import { ArrowDownTrayIconOutline, XMarkIconOutline } from '@neo4j-ndl/react/icons';
import {
  ChatbotProps,
  ChatTemplate,
  Chunk,
  Community,
  CustomFile,
  Entity,
  ExtendedNode,
  ExtendedRelationship,
  Messages,
  ResponseMode,
  TemporaryContext,
  metricstate,
  multimodelmetric,
  nodeDetailsProps,
} from '../../types';
import { chatBotAPI, cancelChatAPI } from '../../services/QnaAPI';
import { checkTokenLimits } from '../../utils/TokenWarning';
import { showNormalToast } from '../../utils/Toasts';
import { v4 as uuidv4 } from 'uuid';
import { useFileContext } from '../../context/UsersFiles';
import { useCredentials } from '../../context/UserCredentials';
import clsx from 'clsx';
import useSpeechSynthesis from '../../hooks/useSpeech';
import FallBackDialog from '../UI/FallBackDialog';
import RichMarkdown from '../UI/RichMarkdown';
import { downloadClickHandler, getDateTime, shouldShowTokenTracking } from '../../utils/Utils';
import ChatModesSwitch from './ChatModesSwitch';
import CommonActions from './CommonChatActions';
import ChatInput from './ChatInput';
import ActiveContextBar from './ActiveContextBar';
import InlineSources from './InlineSources';
import CommandPalette from './CommandPalette';
import PasteTextModal from './PasteTextModal';
import EditableMessageBubble from './EditableMessageBubble';
import FollowUpSuggestions from './FollowUpSuggestions';
import TypingIndicator from './TypingIndicator';
import { useFollowUpSuggestions } from '../../hooks/useFollowUpSuggestions';
import Loader from '../../utils/Loader';
const InfoModal = lazy(() => import('./ChatInfoModal'));
if (typeof window !== 'undefined') {
  if (!sessionStorage.getItem('session_id')) {
    const id = uuidv4();
    sessionStorage.setItem('session_id', id);
  }
}
const sessionId = sessionStorage.getItem('session_id') ?? '';

const Chatbot: FC<ChatbotProps> = (props) => {
  const {
    messages: listMessages,
    setMessages: setListMessages,
    isLoading,
    isFullScreen,
    connectionStatus,
    isChatOnly,
    isDeleteChatLoading,
  } = props;
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState<boolean>(isLoading);
  const { model, chatModes, selectedRows, filesData } = useFileContext();
  const { userCredentials } = useCredentials();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showInfoModal, setShowInfoModal] = useState<boolean>(false);
  const [sourcesModal, setSourcesModal] = useState<string[]>([]);
  const [modelModal, setModelModal] = useState<string>('');
  const [responseTime, setResponseTime] = useState<number>(0);
  const [tokensUsed, setTokensUsed] = useState<number>(0);
  const [cypherQuery, setcypherQuery] = useState<string>('');
  const [chatsMode, setChatsMode] = useState<string>('graph+vector+fulltext');
  const [graphEntitites, setgraphEntitites] = useState<[]>([]);
  const [messageError, setmessageError] = useState<string>('');
  const [entitiesModal, setEntitiesModal] = useState<string[]>([]);
  const [nodeDetailsModal, setNodeDetailsModal] = useState<nodeDetailsProps>({});
  const [metricQuestion, setMetricQuestion] = useState<string>('');
  const [metricAnswer, setMetricAnswer] = useState<string>('');
  const [metricContext, setMetricContext] = useState<string>('');
  const [nodes, setNodes] = useState<ExtendedNode[]>([]);
  const [relationships, setRelationships] = useState<ExtendedRelationship[]>([]);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [metricDetails, setMetricDetails] = useState<metricstate | null>(null);
  const [infoEntities, setInfoEntities] = useState<Entity[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [infoLoading, toggleInfoLoading] = useReducer((s) => !s, false);
  const [metricsLoading, toggleMetricsLoading] = useReducer((s) => !s, false);
  const downloadLinkRef = useRef<HTMLAnchorElement>(null);
  const [activeChat, setActiveChat] = useState<Messages | null>(null);
  const [multiModelMetrics, setMultiModelMetrics] = useState<multimodelmetric[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [_, copy] = useCopyToClipboard();
  const { speak, cancel, speaking } = useSpeechSynthesis({
    onEnd: () => {
      setListMessages((msgs) => msgs.map((msg) => ({ ...msg, speaking: false })));
    },
  });

  // Chat enhancement states
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [additionalContext, setAdditionalContext] = useState<TemporaryContext | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [chatAttachedFiles, setChatAttachedFiles] = useState<{ name: string; content: string }[]>([]);

  let selectedFileNames: CustomFile[] = filesData.filter(
    (f) => selectedRows.includes(f.id) && ['Completed'].includes(f.status)
  );

  const lastAiMessage = [...listMessages].reverse().find((m) => m.user === 'chatbot' && !m.isLoading && !m.isTyping);
  const lastAiContent = lastAiMessage?.modes[lastAiMessage.currentMode]?.message || '';
  const lastAiEntities = lastAiMessage?.modes[lastAiMessage.currentMode]?.entities || [];
  const followUpSuggestions = useFollowUpSuggestions(lastAiContent, chatsMode, lastAiEntities);

  const handleInputChange = (value: string) => {
    setInputMessage(value);
  };

  const handleCommandSelect = (template: ChatTemplate) => {
    setInputMessage(template.template);
    setShowCommandPalette(false);
    setCommandQuery('');
  };

  const handleCommandTrigger = (query: string) => {
    setCommandQuery(query);
    setShowCommandPalette(true);
  };

  const handlePasteText = (text: string) => {
    setPastedText(text);
    setShowPasteModal(true);
  };

  const handleUseAsContext = (text: string) => {
    setAdditionalContext((prev) => ({ ...prev, additionalText: text }));
    showNormalToast('文本已附加为上下文，将在下次提问时使用');
  };

  const handleUseAsQuestion = (text: string) => {
    setInputMessage(text);
  };

  const handleRemoveFile = (_fileId: string) => {
    // This would need access to setSelectedRows from context - handled via props
  };

  const handleStartEdit = (msg: Messages) => {
    const content = msg.modes[msg.currentMode]?.message || '';
    setEditValue(content);
    setEditingMessageId(msg.id);
  };

  const handleCancelEdit = () => {
    setEditingMessageId(null);
    setEditValue('');
  };

  const handleConfirmEdit = async (newContent: string) => {
    const msgIndex = listMessages.findIndex((m) => m.id === editingMessageId);
    if (msgIndex === -1) return;
    setListMessages((prev) => prev.slice(0, msgIndex));
    setEditingMessageId(null);
    setEditValue('');
    await doSubmit(newContent);
  };

  const handleFollowUpSelect = (suggestion: string) => {
    setInputMessage(suggestion);
  };

  const handleLocalFileAttach = async (files: File[]) => {
    const newFiles: { name: string; content: string }[] = [];
    for (const file of files) {
      if (file.size > 500 * 1024) {
        showNormalToast(`文件 "${file.name}" 超过 500KB，无法作为上下文`);
        continue;
      }
      try {
        const content = await file.text();
        if (content.trim().length === 0) {
          showNormalToast(`文件 "${file.name}" 内容为空`);
          continue;
        }
        newFiles.push({ name: file.name, content });
      } catch {
        showNormalToast(`无法读取文件 "${file.name}"，可能是二进制格式`);
      }
    }
    if (newFiles.length > 0) {
      setChatAttachedFiles((prev) => [...prev, ...newFiles]);
      showNormalToast(`已附加 ${newFiles.length} 个文件作为上下文`);
    }
  };

  const saveInfoEntitites = (entities: Entity[]) => {
    setInfoEntities(entities);
  };

  const saveNodes = (chatNodes: ExtendedNode[]) => {
    setNodes(chatNodes);
  };

  const saveChatRelationships = (chatRels: ExtendedRelationship[]) => {
    setRelationships(chatRels);
  };

  const saveChunks = (chatChunks: Chunk[]) => {
    setChunks(chatChunks);
  };
  const saveMultimodemetrics = (metrics: multimodelmetric[]) => {
    setMultiModelMetrics(metrics);
  };
  const saveMetrics = (metricInfo: metricstate) => {
    setMetricDetails(metricInfo);
  };
  const saveCommunities = (chatCommunities: Community[]) => {
    setCommunities(chatCommunities);
  };

  const simulateTypingEffect = (messageId: number, response: ResponseMode, mode: string, message: string) => {
    let index = 0;
    let lastTimestamp: number | null = null;
    const TYPING_INTERVAL = 20;
    const animate = (timestamp: number) => {
      if (lastTimestamp === null) {
        lastTimestamp = timestamp;
      }
      const elapsed = timestamp - lastTimestamp;
      if (elapsed >= TYPING_INTERVAL) {
        if (index < message.length) {
          const nextIndex = index + 1;
          const currentTypedText = message.substring(0, nextIndex);
          setListMessages((msgs) =>
            msgs.map((msg) => {
              if (msg.id === messageId) {
                return {
                  ...msg,
                  modes: {
                    ...msg.modes,
                    [mode]: {
                      ...response,
                      message: currentTypedText,
                    },
                  },
                  isTyping: true,
                  speaking: false,
                  copying: false,
                };
              }
              return msg;
            })
          );
          index = nextIndex;
          lastTimestamp = timestamp;
        } else {
          setListMessages((msgs) => {
            const activeMessage = msgs.find((message) => message.id === messageId);
            let sortedModes: Record<string, ResponseMode>;
            if (activeMessage) {
              sortedModes = Object.fromEntries(
                chatModes.filter((m) => m in activeMessage.modes).map((key) => [key, activeMessage?.modes[key]])
              );
            }
            return msgs.map((msg) => (msg.id === messageId ? { ...msg, isTyping: false, modes: sortedModes } : msg));
          });
          return;
        }
      }
      requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  };

  const doSubmit = async (messageText: string) => {
    const datetime = getDateTime();
    const userMessage: Messages = {
      id: Date.now(),
      user: 'user',
      datetime: datetime,
      currentMode: chatModes[0],
      modes: {},
    };
    userMessage.modes[chatModes[0]] = { message: messageText };
    setListMessages((prev) => [...prev, userMessage]);
    const chatbotMessageId = Date.now() + 1;
    const chatbotMessage: Messages = {
      id: chatbotMessageId,
      user: 'chatbot',
      datetime: new Date().toLocaleString(),
      isTyping: true,
      isLoading: true,
      modes: {},
      currentMode: chatModes[0],
    };
    setListMessages((prev) => [...prev, chatbotMessage]);
    try {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      let ctx = additionalContext || undefined;
      if (chatAttachedFiles.length > 0) {
        const fileText = chatAttachedFiles.map((f) => `[文件: ${f.name}]\n${f.content}`).join('\n\n');
        ctx = { ...ctx, additionalText: (ctx?.additionalText ? ctx.additionalText + '\n\n' : '') + fileText };
      }
      const apiCalls = chatModes.map((mode) =>
        chatBotAPI(
          messageText,
          sessionId,
          model,
          mode,
          selectedFileNames?.map((f) => f.name),
          ctx,
          controller.signal
        )
      );
      setInputMessage('');
      setAdditionalContext(null);
      setChatAttachedFiles([]);
      const results = await Promise.allSettled(apiCalls);
      results.forEach((result, index) => {
        const mode = chatModes[index];
        if (result.status === 'fulfilled') {
          // @ts-ignore
          if (result.value.response.data.status === 'Success') {
            const response = result.value.response.data.data;
            const responseMode: ResponseMode = {
              message: response.message,
              sources: response.info.sources,
              model: response.info.model,
              total_tokens: response.info.total_tokens,
              response_time: response.info.response_time,
              cypher_query: response.info.cypher_query,
              graphonly_entities: response.info.context ?? [],
              entities: response.info.entities ?? [],
              nodeDetails: response.info.nodedetails,
              error: response.info.error,
              metric_question: response.info?.metric_details?.question ?? '',
              metric_answer: response.info?.metric_details?.answer ?? '',
              metric_contexts: response.info?.metric_details?.contexts ?? '',
            };
            if (index === 0) {
              simulateTypingEffect(chatbotMessageId, responseMode, mode, responseMode.message);
            } else {
              setListMessages((prev) =>
                prev.map((msg) =>
                  (msg.id === chatbotMessageId ? { ...msg, modes: { ...msg.modes, [mode]: responseMode } } : msg)
                )
              );
            }
          } else {
            const response = result.value.response.data;
            const responseMode: ResponseMode = {
              message: response.message,
              error: response.error,
            };
            if (index === 0) {
              simulateTypingEffect(chatbotMessageId, responseMode, response.data, responseMode.message);
            } else {
              setListMessages((prev) =>
                prev.map((msg) =>
                  (msg.id === chatbotMessageId ? { ...msg, modes: { ...msg.modes, [mode]: responseMode } } : msg)
                )
              );
            }
          }
        } else {
          console.error(`API call failed for mode ${mode}:`, result.reason);
          setListMessages((prev) =>
            prev.map((msg) =>
              (msg.id === chatbotMessageId
                ? {
                    ...msg,
                    modes: {
                      ...msg.modes,
                      [mode]: { message: '无法获取该模式的回复。', error: result.reason },
                    },
                  }
                : msg)
            )
          );
        }
      });
      setListMessages((prev) =>
        prev.map((msg) => (msg.id === chatbotMessageId ? { ...msg, isLoading: false, isTyping: false } : msg))
      );
    } catch (error) {
      console.error('Error in handling chat:', error);
      if (error instanceof Error) {
        setListMessages((prev) =>
          prev.map((msg) =>
            (msg.id === chatbotMessageId
              ? {
                  ...msg,
                  isLoading: false,
                  isTyping: false,
                  modes: {
                    [chatModes[0]]: {
                      message: '处理您的请求时发生错误。',
                      error: error.message,
                    },
                  },
                }
              : msg)
          )
        );
      }
    }
  };

  const handleSubmit = async (e?: { preventDefault: () => void }) => {
    e?.preventDefault?.();
    if (!inputMessage.trim()) return;

    const SHOW_TOKEN_TRACKING_IN_CHAT = false;
    if (
      SHOW_TOKEN_TRACKING_IN_CHAT &&
      userCredentials &&
      connectionStatus &&
      shouldShowTokenTracking(userCredentials.email)
    ) {
      const tokenCheck = await checkTokenLimits(userCredentials);
      if (tokenCheck.shouldWarn) {
        showNormalToast(tokenCheck.message);
      }
    }

    const msg = inputMessage;
    setInputMessage('');
    await doSubmit(msg);
  };

  const scrollToBottom = () => {
    const scrollContainer = document.getElementById('chatScrollContainer');
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
    }
  };
  useEffect(() => {
    scrollToBottom();
    setLoading(() => listMessages.some((msg) => msg.isLoading || msg.isTyping));
  }, [listMessages]);

  const handleCopy = (message: string, id: number) => {
    copy(message);
    setListMessages((msgs) =>
      msgs.map((msg) => {
        if (msg.id === id) {
          msg.copying = true;
        }
        return msg;
      })
    );
    setTimeout(() => {
      setListMessages((msgs) =>
        msgs.map((msg) => {
          if (msg.id === id) {
            msg.copying = false;
          }
          return msg;
        })
      );
    }, 2000);
  };

  const handleCancel = (id: number) => {
    cancel();
    setListMessages((msgs) => msgs.map((msg) => (msg.id === id ? { ...msg, speaking: false } : msg)));
  };

  const handleSpeak = (chatMessage: string, id: number) => {
    speak({ text: chatMessage }, typeof window !== 'undefined' && window.speechSynthesis != undefined);
    setListMessages((msgs) => {
      const messageWithSpeaking = msgs.find((msg) => msg.speaking);
      return msgs.map((msg) => (msg.id === id && !messageWithSpeaking ? { ...msg, speaking: true } : msg));
    });
  };

  const handleSwitchMode = (messageId: number, newMode: string) => {
    const activespeechId = listMessages.find((msg) => msg.speaking)?.id;
    if (speaking && messageId === activespeechId) {
      cancel();
      setListMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, currentMode: newMode, speaking: false } : msg))
      );
    } else {
      setListMessages((prev) => prev.map((msg) => (msg.id === messageId ? { ...msg, currentMode: newMode } : msg)));
    }
  };

  const detailsHandler = useCallback((chat: Messages, previousActiveChat: Messages | null) => {
    const currentMode = chat.modes[chat.currentMode];
    setModelModal(currentMode.model ?? '');
    setSourcesModal(currentMode.sources ?? []);
    setResponseTime(currentMode.response_time ?? 0);
    setTokensUsed(currentMode.total_tokens ?? 0);
    setcypherQuery(currentMode.cypher_query ?? '');
    setShowInfoModal(true);
    setChatsMode(chat.currentMode ?? '');
    setgraphEntitites(currentMode.graphonly_entities ?? []);
    setEntitiesModal(currentMode.entities ?? []);
    setmessageError(currentMode.error ?? '');
    setNodeDetailsModal(currentMode.nodeDetails ?? {});
    setMetricQuestion(currentMode.metric_question ?? '');
    setMetricContext(currentMode.metric_contexts ?? '');
    setMetricAnswer(currentMode.metric_answer ?? '');
    setActiveChat(chat);
    if (
      (previousActiveChat != null && chat.id != previousActiveChat?.id) ||
      (previousActiveChat != null && chat.currentMode != previousActiveChat.currentMode)
    ) {
      setNodes([]);
      setChunks([]);
      setInfoEntities([]);
      setMetricDetails(null);
    }
    if (previousActiveChat != null && chat.id != previousActiveChat?.id) {
      setMultiModelMetrics([]);
    }
  }, []);

  const speechHandler = useCallback((chat: Messages) => {
    if (chat.speaking) {
      handleCancel(chat.id);
    } else {
      handleSpeak(chat.modes[chat.currentMode]?.message, chat.id);
    }
  }, []);

  return (
    <div className='n-bg-palette-neutral-bg-weak flex! flex-col min-h-full max-h-full overflow-hidden relative'>
      {isDeleteChatLoading && (
        <div className='chatbot-deleteLoader'>
          <Loader title='正在删除...'></Loader>
        </div>
      )}
      <div
        id='chatScrollContainer'
        className={`flex-1 min-h-0 overflow-y-auto chatBotContainer ${
          isChatOnly
            ? 'min-h-[calc(100dvh-var(--header-height)-56px)] max-h-[calc(100dvh-var(--header-height)-56px)]'
            : ''
        }`}
      >
        <div className={`mx-auto py-5 ${isFullScreen ? 'max-w-[760px]' : 'w-full'} px-4`}>
          <div className='flex! flex-col gap-6'>
            {listMessages.map((chat, index) => {
              const messagechatModes = Object.keys(chat.modes);
              const isUser = chat.user !== 'chatbot';
              const isLastMessage = index === listMessages.length - 1;
              const isEditing = editingMessageId === chat.id;
              return (
                <div
                  ref={isLastMessage ? messagesEndRef : undefined}
                  key={chat.id}
                  className={clsx('group flex! flex-col', isUser ? 'items-end' : 'items-start')}
                >
                  <div
                    className={clsx(
                      'relative px-4 py-3 max-w-[85%] shadow-sm',
                      isUser
                        ? 'rounded-[18px_18px_4px_18px] bg-[#e3f2fd] dark:bg-[#1a3a5c] text-gray-900 dark:text-gray-100'
                        : 'rounded-[18px_18px_18px_4px] n-bg-palette-neutral-bg-default n-text-palette-neutral-text-default border! n-border-palette-neutral-border-weak'
                    )}
                  >
                    {isUser && isEditing ? (
                      <EditableMessageBubble
                        isEditing={isEditing}
                        editValue={editValue}
                        onStartEdit={() => {}}
                        onCancelEdit={handleCancelEdit}
                        onConfirmEdit={handleConfirmEdit}
                        onValueChange={setEditValue}
                      />
                    ) : (
                      <>
                        <div className='flex items-start gap-2'>
                          <div className='flex-1 min-w-0'>
                            <RichMarkdown
                              content={chat.modes[chat.currentMode]?.message || ''}
                              className='chat-prose text-[14px] leading-relaxed'
                            />
                            {chat.isTyping && <TypingIndicator isTyping={true} isLoading={false} />}
                          </div>
                          {isUser && !chat.isLoading && (
                            <EditableMessageBubble
                              isEditing={false}
                              editValue=''
                              onStartEdit={() => handleStartEdit(chat)}
                              onCancelEdit={handleCancelEdit}
                              onConfirmEdit={handleConfirmEdit}
                              onValueChange={setEditValue}
                            />
                          )}
                        </div>
                        {chat.user === 'chatbot' && chat.isLoading && !chat.modes[chat.currentMode]?.message && (
                          <TypingIndicator isTyping={false} isLoading={true} />
                        )}
                        {chat.user === 'chatbot' && !chat.isLoading && !chat.isTyping && (
                          <InlineSources
                            sources={chat.modes[chat.currentMode]?.sources}
                            model={chat.modes[chat.currentMode]?.model}
                            responseTime={chat.modes[chat.currentMode]?.response_time}
                          />
                        )}
                      </>
                    )}
                  </div>
                  <div className='flex! items-center gap-2 mt-1.5 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200'>
                    <span className='text-[11px] n-text-palette-neutral-text-weaker'>{chat.datetime}</span>
                    {chat.user === 'chatbot' &&
                      chat.id !== 2 &&
                      !chat.isLoading &&
                      !chat.isTyping && (
                        <>
                          <CommonActions
                            chat={chat}
                            copyHandler={handleCopy}
                            detailsHandler={detailsHandler}
                            listMessages={listMessages}
                            speechHandler={speechHandler}
                            activeChat={activeChat}
                          />
                          {messagechatModes.length > 1 && (
                            <ChatModesSwitch
                              currentMode={chat.currentMode}
                              switchToOtherMode={(idx: number) => {
                                const modes = Object.keys(chat.modes);
                                handleSwitchMode(chat.id, modes[idx]);
                              }}
                              isFullScreen={!!isFullScreen}
                              currentModeIndex={messagechatModes.indexOf(chat.currentMode)}
                              modescount={messagechatModes.length}
                            />
                          )}
                        </>
                      )}
                  </div>
                  {isLastMessage && chat.user === 'chatbot' && !chat.isLoading && !chat.isTyping && (
                    <FollowUpSuggestions
                      suggestions={followUpSuggestions}
                      onSelect={handleFollowUpSelect}
                      visible={followUpSuggestions.length > 0}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className='n-bg-palette-neutral-bg-weak px-4 pb-5 pt-3'>
        <div className='relative rounded-[20px] n-bg-palette-neutral-bg-default shadow-[0_-2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_-2px_12px_rgba(0,0,0,0.3)] border! n-border-palette-neutral-border-weak focus-within:n-border-palette-primary-border-strong focus-within:shadow-[0_-2px_16px_rgba(0,0,0,0.1)] transition-all duration-200'>
          <ActiveContextBar
            selectedFiles={selectedFileNames}
            currentMode={chatModes}
            onRemoveFile={handleRemoveFile}
          />
          <CommandPalette
            query={commandQuery}
            visible={showCommandPalette}
            onSelect={handleCommandSelect}
            onClose={() => setShowCommandPalette(false)}
          />
          <div className='px-4 pt-3'>
            <ChatInput
              value={inputMessage}
              onChange={handleInputChange}
              onSubmit={handleSubmit}
              onPaste={handlePasteText}
              onCommandTrigger={handleCommandTrigger}
              disabled={loading || !connectionStatus}
            />
          </div>
          <div className='flex! items-center justify-between px-4 py-2.5'>
            <div className='flex! items-center gap-1.5'>
              <label
                className='flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer'
                title='上传本地文件'
              >
                <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' strokeWidth={2}>
                  <path strokeLinecap='round' strokeLinejoin='round' d='M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13' />
                </svg>
                <span>附件</span>
                {chatAttachedFiles.length > 0 && (
                  <span className='ml-0.5 px-1.5 py-0 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 text-[10px]'>
                    {chatAttachedFiles.length}
                  </span>
                )}
                <input
                  type='file'
                  multiple
                  className='hidden'
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) {
                      handleLocalFileAttach(files);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <div className='flex! items-center gap-1.5'>
              {loading && (
                <button
                  type='button'
                  onClick={() => {
                    abortControllerRef.current?.abort();
                    abortControllerRef.current = null;
                    cancelChatAPI(sessionId);
                    setListMessages((prev) => prev.filter((msg) => !msg.isLoading && !msg.isTyping));
                    setLoading(false);
                  }}
                  className='flex-shrink-0 w-8 h-8 rounded-full flex! items-center justify-center bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors'
                  title='停止生成'
                >
                  <svg className='w-3.5 h-3.5' fill='currentColor' viewBox='0 0 24 24'>
                    <rect x='6' y='6' width='12' height='12' rx='2' />
                  </svg>
                </button>
              )}
              <SpotlightTarget id='chatbtn' hasPulse={true} indicatorVariant='border'>
                <button
                  type='button'
                  disabled={loading || !connectionStatus || !inputMessage.trim()}
                  onClick={handleSubmit}
                  className='flex-shrink-0 w-10 h-10 rounded-full flex! items-center justify-center bg-[#4f6ef7] hover:bg-[#3b5de7] text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors shadow-sm'
                  title='发送'
                >
                  <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24' strokeWidth={2.5}>
                    <path strokeLinecap='round' strokeLinejoin='round' d='M12 19V5m0 0l-6 6m6-6l6 6' />
                  </svg>
                </button>
              </SpotlightTarget>
            </div>
          </div>
        </div>
        {chatAttachedFiles.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5 px-3 mt-2'>
            {chatAttachedFiles.map((f, idx) => (
              <span
                key={idx}
                className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 max-w-[160px]'
              >
                <svg className='w-3 h-3 flex-shrink-0' fill='none' stroke='currentColor' viewBox='0 0 24 24' strokeWidth={2}>
                  <path strokeLinecap='round' strokeLinejoin='round' d='M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z' />
                </svg>
                <span className='truncate'>{f.name}</span>
                <button
                  type='button'
                  onClick={() => setChatAttachedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className='ml-0.5 opacity-50 hover:opacity-100'
                >
                  <XMarkIconOutline className='w-3 h-3' />
                </button>
              </span>
            ))}
          </div>
        )}
        {additionalContext?.additionalText && (
          <div className='flex items-center gap-1.5 text-xs px-3 mt-2'>
            <span className='px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'>
              已附加上下文 ({additionalContext.additionalText.length} 字符)
            </span>
            <button
              type='button'
              onClick={() => setAdditionalContext(null)}
              className='text-gray-400 hover:text-red-500 transition-colors'
            >
              <XMarkIconOutline className='w-3.5 h-3.5' />
            </button>
          </div>
        )}
      </div>
      <PasteTextModal
        isOpen={showPasteModal}
        onClose={() => setShowPasteModal(false)}
        onUseAsContext={handleUseAsContext}
        onUseAsQuestion={handleUseAsQuestion}
        pastedText={pastedText}
      />
      <Suspense fallback={<FallBackDialog />}>
        <Modal
          modalProps={{
            id: 'retrieval-information',
            className: 'n-p-token-4 n-bg-palette-neutral-bg-weak n-rounded-lg',
          }}
          onClose={() => setShowInfoModal(false)}
          isOpen={showInfoModal}
          size={'large'}
        >
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
            <IconButton
              size='large'
              htmlAttributes={{
                title: '下载对话信息',
              }}
              isClean
              ariaLabel='下载对话信息'
              isDisabled={metricsLoading || infoLoading}
              onClick={() => {
                downloadClickHandler(
                  {
                    chatResponse: activeChat,
                    chunks,
                    metricDetails,
                    communities,
                    responseTime,
                    entities: infoEntities,
                    nodes,
                    tokensUsed,
                    model,
                    multiModelMetrics,
                  },
                  downloadLinkRef,
                  'cool-kb-chat-details.json'
                );
              }}
            >
              <ArrowDownTrayIconOutline className='n-size-token-7' />
              <TextLink ref={downloadLinkRef} className='hidden!'>
                ""
              </TextLink>
            </IconButton>
            <IconButton
              size='large'
              htmlAttributes={{
                title: '关闭弹窗',
              }}
              ariaLabel='关闭弹窗'
              isClean
              onClick={() => setShowInfoModal(false)}
            >
              <XMarkIconOutline className='n-size-token-7' />
            </IconButton>
          </div>
          <InfoModal
            sources={sourcesModal}
            model={modelModal}
            entities_ids={entitiesModal}
            response_time={responseTime}
            total_tokens={tokensUsed}
            mode={chatsMode}
            cypher_query={cypherQuery}
            graphonly_entities={graphEntitites}
            error={messageError}
            nodeDetails={nodeDetailsModal}
            metricanswer={metricAnswer}
            metriccontexts={metricContext}
            metricquestion={metricQuestion}
            metricmodel={model}
            nodes={nodes}
            infoEntities={infoEntities}
            relationships={relationships}
            chunks={chunks}
            metricDetails={activeChat != undefined && metricDetails != null ? metricDetails : undefined}
            metricError={activeChat != undefined && metricDetails != null ? (metricDetails.error as string) : ''}
            communities={communities}
            infoLoading={infoLoading}
            metricsLoading={metricsLoading}
            saveInfoEntitites={saveInfoEntitites}
            saveChatRelationships={saveChatRelationships}
            saveChunks={saveChunks}
            saveCommunities={saveCommunities}
            saveMetrics={saveMetrics}
            saveNodes={saveNodes}
            toggleInfoLoading={toggleInfoLoading}
            toggleMetricsLoading={toggleMetricsLoading}
            saveMultimodemetrics={saveMultimodemetrics}
            activeChatmodes={activeChat?.modes}
            multiModelMetrics={multiModelMetrics}
          />
        </Modal>
      </Suspense>
    </div>
  );
};

export default Chatbot;
