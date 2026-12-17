import { Dispatch, SetStateAction, useEffect, useState, useCallback, useReducer } from 'react';
import { useLocation } from 'react-router';
import { useSearchParams } from 'react-router-dom';
import { MessageContextWrapper, useMessageContext } from '../../context/UserMessages';
import UserCredentialsWrapper, { useCredentials } from '../../context/UserCredentials';
import { FileContextProvider } from '../../context/UsersFiles';
import Chatbot from './Chatbot';
import ConnectionModal from '../Popups/ConnectionModal/ConnectionModal';
import Header from '../Layout/Header';
import { clearChatAPI, getChatHistoryAPI } from '../../services/QnaAPI';
import { ChatProps, connectionState, Messages, UserCredentials } from '../../types';
import { convertChatHistoryToMessages, getIsLoading } from '../../utils/Utils';
import ThemeWrapper from '../../context/ThemeWrapper';
import { SpotlightProvider } from '@neo4j-ndl/react';
import { envConnectionAPI } from '../../services/ConnectAPI';
import { showErrorToast } from '../../utils/Toasts';
import { useAuth0 } from '@auth0/auth0-react';
import { SKIP_AUTH } from '../../utils/Constants';

const loadChatHistory = async (setMessages: Dispatch<SetStateAction<Messages[]>>) => {
  try {
    const chatHistoryResponse = await getChatHistoryAPI();
    const history = chatHistoryResponse?.data?.data?.messages;
    if (Array.isArray(history) && history.length) {
      setMessages(convertChatHistoryToMessages(history));
    }
  } catch (error) {
    // Error loading chat history
  }
};

const ChatContent: React.FC<ChatProps> = ({ chatMessages }) => {
  const [searchParams] = useSearchParams();
  const { clearHistoryData, messages, setMessages, setClearHistoryData, setIsDeleteChatLoading, isDeleteChatLoading } =
    useMessageContext();
  const { setUserCredentials, setConnectionStatus, connectionStatus, setShowDisconnectButton } = useCredentials();
  const { isLoading: isAuthLoading } = useAuth0();
  const [showBackButton, setShowBackButton] = useReducer((state) => !state, false);
  const [openConnection, setOpenConnection] = useState<connectionState>({
    openPopUp: false,
    chunksExists: false,
    vectorIndexMisMatch: false,
    chunksExistsWithDifferentDimension: false,
  });
  const resolveConnectionFromBackend = useCallback(async (): Promise<boolean> => {
    try {
      const backendApiResponse = await envConnectionAPI();
      const connectionData = backendApiResponse.data;
      if (connectionData.data && connectionData.status === 'Success') {
        const credentials: UserCredentials = {
          uri: connectionData.data.uri,
          connection: 'backendApi',
          email: '',
          database: connectionData.data.database,
        };
        setUserCredentials(credentials);
        setConnectionStatus(Boolean(connectionData.data.graph_connection));
        setShowDisconnectButton(true);
        if (chatMessages.length) {
          setMessages(chatMessages);
        } else if (connectionData.data.graph_connection) {
          await loadChatHistory(setMessages);
        }
        return true;
      }
      if (!connectionData.data && connectionData.status === 'Success') {
        const storedCredentials = localStorage.getItem('neo4j.connection');
        if (storedCredentials) {
          const parsed = JSON.parse(storedCredentials) as UserCredentials;
          parsed.password = atob(parsed.password as string);
          setUserCredentials(parsed);
          setConnectionStatus(Boolean(parsed.connection === 'connectAPI'));
          setShowDisconnectButton(true);
          if (chatMessages.length) {
            setMessages(chatMessages);
          } else if (parsed.connection === 'connectAPI') {
            await loadChatHistory(setMessages);
          }
          return true;
        }
      }
    } catch (_err) {
      const message =
        _err instanceof Error ? _err.message : '无法连接到后端。请检查您的连接。';
      showErrorToast(message);
    }
    return false;
  }, [chatMessages, setUserCredentials, setConnectionStatus, setShowDisconnectButton, setMessages]);

  const initialiseConnection = useCallback(async () => {
    const urlParams = searchParams;
    const uri = urlParams.get('uri');
    const user = urlParams.get('user');
    const encodedPassword = urlParams.get('password');
    const database = urlParams.get('database');
    const port = urlParams.get('port');
    const email = urlParams.get('email');
    const openModal = urlParams.get('open') === 'true';
    const connectionStatus = urlParams.get('connectionStatus') === 'true';
    if (openModal || !(uri && user && encodedPassword && database && port)) {
      if (connectionStatus) {
        setShowBackButton();
        setConnectionStatus(connectionStatus);
        if (chatMessages.length) {
          setMessages(chatMessages);
        }
      } else {
        const resolved = await resolveConnectionFromBackend();
        if (!resolved) {
          setOpenConnection((prev) => ({ ...prev, openPopUp: true }));
        }
      }
    } else {
      const credentialsForAPI: UserCredentials = {
        uri,
        userName: user,
        password: atob(atob(encodedPassword)),
        database,
        port,
        email: email ?? '',
      };
      setShowBackButton();
      setUserCredentials(credentialsForAPI);
      setConnectionStatus(true);
      setShowDisconnectButton(true);
      if (chatMessages.length) {
        setMessages(chatMessages);
      } else {
        await loadChatHistory(setMessages);
      }
      window.history.replaceState({}, document.title, `#${window.location.hash.split('?')[0]}`);
    }
  }, [chatMessages, setUserCredentials, setConnectionStatus, setMessages, resolveConnectionFromBackend]);

  useEffect(() => {
    // Wait for Auth0 to restore the session so requests carry a valid bearer token
    if (!SKIP_AUTH && isAuthLoading) {
      return;
    }
    initialiseConnection();
  }, [initialiseConnection, isAuthLoading]);
  /**
   * Handles successful connection establishment.
   */
  const handleConnectionSuccess = () => {
    setConnectionStatus(true);
    setShowDisconnectButton(true);
    setOpenConnection((prev) => ({ ...prev, openPopUp: false }));
    const params = new URLSearchParams(searchParams);
    params.delete('openModal');
    const newUrl = params.toString() ? `?${params.toString()}` : '';
    window.history.replaceState({}, document.title, `#${window.location.hash.split('?')[0]}${newUrl}`);
  };
  /**
   * Clears chat history by calling the API.
   */
  const deleteOnClick = async () => {
    try {
      setClearHistoryData(true);
      setIsDeleteChatLoading(true);
      // const credentials = JSON.parse(localStorage.getItem('neo4j.connection') || '{}') as UserCredentials;
      const sessionId = sessionStorage.getItem('session_id') || '';
      const response = await clearChatAPI(sessionId);
      setIsDeleteChatLoading(false);
      if (response.data.status !== 'Success') {
        setClearHistoryData(false);
      }
    } catch (error) {
      setIsDeleteChatLoading(false);
      showErrorToast(error instanceof Error ? error.message : '清空对话历史记录时出错');
      setClearHistoryData(false);
    }
  };
  useEffect(() => {
    if (clearHistoryData) {
      const currentDateTime = new Date();
      setMessages([
        {
          datetime: `${currentDateTime.toLocaleDateString()} ${currentDateTime.toLocaleTimeString()}`,
          id: 2,
          modes: {
            'graph+vector+fulltext': {
              message:
                '欢迎使用酷库知识图谱对话。您可以提问关于已完全处理的文档的问题。',
            },
          },
          user: 'chatbot',
          currentMode: 'graph+vector+fulltext',
        },
      ]);
      setClearHistoryData(false);
    }
  }, [clearHistoryData, setMessages]);
  return (
    <>
      <ConnectionModal
        open={openConnection.openPopUp && !connectionStatus}
        setOpenConnection={setOpenConnection}
        setConnectionStatus={setConnectionStatus}
        isVectorIndexMatch={false}
        chunksExistsWithoutEmbedding={false}
        chunksExistsWithDifferentEmbedding={false}
        onSuccess={handleConnectionSuccess}
        isChatOnly={true}
      />
      <div>
        <Header
          chatOnly={true}
          deleteOnClick={deleteOnClick}
          setOpenConnection={setOpenConnection}
          showBackButton={showBackButton}
        />
        <div>
          <Chatbot
            isFullScreen
            isChatOnly
            messages={messages}
            setMessages={setMessages}
            clear={clearHistoryData}
            isLoading={getIsLoading(messages)}
            connectionStatus={connectionStatus}
            isDeleteChatLoading={isDeleteChatLoading}
          />
        </div>
      </div>
    </>
  );
};
/**
 * ChatOnlyComponent
 * Wrapper component to provide necessary context and initialize chat functionality.
 */
const ChatOnlyComponent: React.FC = () => {
  const location = useLocation();
  const chatMessages = (location.state?.messages as Messages[]) || [];
  return (
    <ThemeWrapper>
      <UserCredentialsWrapper>
        <SpotlightProvider>
          <FileContextProvider>
            <MessageContextWrapper>
              <ChatContent chatMessages={chatMessages} />
            </MessageContextWrapper>
          </FileContextProvider>
        </SpotlightProvider>
      </UserCredentialsWrapper>
    </ThemeWrapper>
  );
};
export default ChatOnlyComponent;
