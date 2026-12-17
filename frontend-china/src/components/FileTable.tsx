import {
  DataGrid,
  DataGridComponents,
  Flex,
  IconButton,
  ProgressBar,
  StatusIndicator,
  TextLink,
  Typography,
  useCopyToClipboard,
  Checkbox,
  Button,
} from '@neo4j-ndl/react';
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  ForwardRefRenderFunction,
} from 'react';
import {
  useReactTable,
  getCoreRowModel,
  createColumnHelper,
  ColumnFiltersState,
  getFilteredRowModel,
  getPaginationRowModel,
  CellContext,
  Table,
  Row,
  getSortedRowModel,
} from '@tanstack/react-table';
import { useFileContext } from '../context/UsersFiles';
import { getSourceNodes } from '../services/GetFiles';
import { getTokenLimits } from '../services/TokenLimits';
import { v4 as uuidv4 } from 'uuid';
import {
  statusCheck,
  isFileCompleted,
  calculateProcessedCount,
  getFileSourceStatus,
  isProcessingFileValid,
  capitalizeWithUnderscore,
  getParsedDate,
} from '../utils/Utils';
import { SourceNode, CustomFile, FileTableProps, UserCredentials, statusupdate, ChildRef } from '../types';
import { useCredentials } from '../context/UserCredentials';
import {
  ArrowPathIconSolid,
  ClipboardDocumentIconSolid,
  DocumentTextIconSolid,
  ExploreIcon,
  PencilIconOutline,
} from '@neo4j-ndl/react/icons';
import CustomProgressBar from './UI/CustomProgressBar';
import subscribe from '../services/PollingAPI';
import { triggerStatusUpdateAPI } from '../services/ServerSideStatusUpdateAPI';
import useServerSideEvent from '../hooks/useSse';
import { AxiosError } from 'axios';
import { XMarkIconOutline } from '@neo4j-ndl/react/icons';
import cancelAPI from '../services/CancelAPI';
import { IconButtonWithToolTip } from './UI/IconButtonToolTip';
import { batchSize, largeFileSize, llms, processTimeUnit } from '../utils/Constants';
import { useLLMConfig } from '../context/LLMConfigContext';
import { showErrorToast, showNormalToast } from '../utils/Toasts';
import { ThemeWrapperContext } from '../context/ThemeWrapper';
import BreakDownPopOver from './BreakDownPopOver';
import { InformationCircleIconOutline } from '@neo4j-ndl/react/icons';
import { useAuth0 } from '@auth0/auth0-react';
import React from 'react';
import TagManager from './Tags/TagManager';
import FileTagEditor from './Tags/FileTagEditor';
import { getTagsAPI, renameDocumentAPI } from '../services/TagAPI';

let onlyfortheFirstRender = true;

const statusLabels: Record<string, string> = {
  Completed: '已完成',
  Processing: '处理中',
  Failed: '失败',
  New: '新建',
  Uploading: '上传中',
  'Ready to Reprocess': '待重新处理',
};

const FileTable: ForwardRefRenderFunction<ChildRef, FileTableProps> = (props, ref) => {
  const { connectionStatus, setConnectionStatus, onInspect, onRetry, onChunkView } = props;
  const { filesData, setFilesData, model, rowSelection, setRowSelection, setSelectedRows, setProcessedCount, queue } =
    useFileContext();
  const { userCredentials, isReadOnlyUser } = useCredentials();
  const { configs: userLLMConfigs } = useLLMConfig();
  const columnHelper = createColumnHelper<CustomFile>();
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isCancellingQueue, setIsCancellingQueue] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [filetypeFilter, setFiletypeFilter] = useState<string>('');
  const [fileSourceFilter, setFileSourceFilter] = useState<string>('');
  const [llmtypeFilter, setLLmtypeFilter] = useState<string>('');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [allTags, setAllTags] = useState<string[]>([]);
  const [tagManagerOpen, setTagManagerOpen] = useState<boolean>(false);
  const [editingTagFile, setEditingTagFile] = useState<string | null>(null);
  const [editingTagRect, setEditingTagRect] = useState<DOMRect | null>(null);
  const [editingFileName, setEditingFileName] = useState<string | null>(null);
  const [editingFileNameValue, setEditingFileNameValue] = useState<string>('');
  // 服务器端分页和排序状态
  const [serverPagination, setServerPagination] = useState({ skip: 0, limit: 10 });
  const serverSorting = useRef({ sort_by: 'updatedAt', sort_order: 'desc' as 'asc' | 'desc' }).current;
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [totalCount, setTotalCount] = useState<number>(0);
  const skipPageResetRef = useRef<boolean>(false);
  const refreshFileDataRef = useRef<() => Promise<void>>(async () => {});

  // 搜索防抖
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setServerPagination((prev) => ({ ...prev, skip: 0 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [_, copy] = useCopyToClipboard();
  const { colorMode } = useContext(ThemeWrapperContext);
  const [copyRow, setCopyRow] = useState<boolean>(false);
  const tableRef = useRef(null);
  const { isAuthenticated } = useAuth0();
  const { updateStatusForLargeFiles } = useServerSideEvent(
    (inMinutes, time, fileName) => {
      showNormalToast(`${fileName} 预计需要约 ${time} ${inMinutes ? processTimeUnit.minutes : processTimeUnit.seconds}`);
    },
    (fileName) => {
      showErrorToast(`${fileName} 处理失败`);
    }
  );

  const handleCopy = (rowData: any) => {
    const rowString = JSON.stringify(rowData, null, 2);
    copy(rowString);
    setCopyRow(true);
    setTimeout(() => {
      setCopyRow(false);
    }, 3000);
  };
  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: ({ table }: { table: Table<CustomFile> }) => {
          const processingcheck = table
            .getPaginationRowModel()
            .rows.map((i) => i.original.status)
            .includes('Processing');
          return (
            <Checkbox
              ariaLabel='header-checkbox'
              isChecked={table.getIsAllPageRowsSelected()}
              onChange={table.getToggleAllPageRowsSelectedHandler()}
              isDisabled={processingcheck}
              htmlAttributes={{
                title: processingcheck
                  ? `文件正在处理中，请选择单个复选框进行删除`
                  : '选择当前页所有行进行删除',
              }}
            />
          );
        },
        cell: ({ row }: { row: Row<CustomFile> }) => {
          return (
            <div className='px-1'>
              <Checkbox
                ariaLabel='row-selection'
                isChecked={row.getIsSelected()}
                isDisabled={
                  !row.getCanSelect() ||
                  row.original.status == 'Uploading' ||
                  row.original.status === 'Processing' ||
                  row.original.status === 'Waiting'
                }
                onChange={row.getToggleSelectedHandler()}
              />
            </div>
          );
        },
        size: 80,
      },
      columnHelper.accessor((row) => row.name, {
        id: 'name',
        cell: (info) => {
          const fileName = info.getValue() as string;
          return (
            <div className='flex items-center gap-1 min-w-0'>
              <span
                className='flex-1 min-w-0 truncate'
                title={
                  (info.row.original?.fileSource === 's3 bucket' && info.row.original?.sourceUrl) ||
                  (info.row.original?.fileSource === 'youtube' && info.row.original?.sourceUrl) ||
                  fileName
                }
              >
                {fileName}
              </span>
              <IconButtonWithToolTip
                placement='right'
                text='重命名'
                size='small'
                label='重命名文件'
                clean
                onClick={() => {
                  setEditingFileName(fileName);
                  setEditingFileNameValue(fileName);
                }}
              >
                <PencilIconOutline className='n-size-token-4' />
              </IconButtonWithToolTip>
            </div>
          );
        },
        header: () => <span>名称</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row.tags, {
        id: 'tags',
        cell: (info) => {
          const tags = info.getValue() || [];
          const fileName = info.row.original.name;
          const isEditing = editingTagFile === fileName;

          const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
            e.stopPropagation();
            if (fileName) {
              if (isEditing) {
                setEditingTagFile(null);
                setEditingTagRect(null);
              } else {
                const rect = e.currentTarget.getBoundingClientRect();
                setEditingTagRect(rect);
                setEditingTagFile(fileName);
              }
            }
          };

          return (
            <div
              className={`flex flex-wrap gap-1 cursor-pointer min-h-[28px] items-center rounded px-1 py-0.5 transition-colors ${isEditing ? 'bg-palette-primary-bg-subdued' : 'hover:bg-palette-neutral-bg-hover'}`}
              onClick={handleClick}
              title='点击编辑标签'
            >
              {tags.length === 0 ? (
                <span className='text-palette-neutral-fg-weak text-xs'>+ 添加标签</span>
              ) : (
                <>
                  {tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className='inline-flex items-center px-2 py-1 rounded text-xs font-normal bg-palette-primary-bg-subdued text-palette-primary-fg-default'
                    >
                      {tag}
                    </span>
                  ))}
                  {tags.length > 2 && (
                    <span className='text-xs font-normal text-palette-neutral-fg-weak'>+{tags.length - 2}</span>
                  )}
                </>
              )}
            </div>
          );
        },
        header: () => <span>标签</span>,
        footer: (info) => info.column.id,
        filterFn: 'tagFilter' as any,
        meta: {
          columnActions: {
            actions: [
              {
                title: (
                  <span className={`${tagFilter === 'All' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    全部标签
                  </span>
                ),
                onClick: () => {
                  setTagFilter('All');
                  table.getColumn('tags')?.setFilterValue(true);
                },
              },
              ...allTags.map((t) => ({
                title: (
                  <span className={`${t === tagFilter ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>{t}</span>
                ),
                onClick: () => {
                  setTagFilter(t);
                  table.getColumn('tags')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              })),
            ],
            hasDefaultSortingActions: false,
          },
        },
      }),
      columnHelper.accessor((row) => row.status, {
        id: 'status',
        cell: (info) => {
          if (info.getValue() != 'Processing') {
            return (
              <div
                className='cellClass flex! gap-1 items-center'
                title={info.row.original?.status === 'Failed' ? info.row.original?.errorMessage : ''}
              >
                <div>
                  <StatusIndicator type={statusCheck(info.getValue())} />
                </div>
                <div>{statusLabels[info.getValue() as string] || info.getValue()}</div>
                {(info.getValue() === 'Completed' || info.getValue() === 'Failed' || info.getValue() === 'Cancelled') &&
                  !isReadOnlyUser && (
                    <span className='mx-1'>
                      <IconButtonWithToolTip
                        placement='right'
                        text='准备重新处理'
                        size='small'
                        label='准备重新处理'
                        clean
                        onClick={() => onRetry(info?.row?.id as string)}
                      >
                        <ArrowPathIconSolid className='n-size-token-4' />
                      </IconButtonWithToolTip>
                    </span>
                  )}
              </div>
            );
          } else if (info.getValue() === 'Processing' && info.row.original.processingProgress === undefined) {
            return (
              <div className='cellClass flex! gap-1 items-center'>
                <div>
                  <StatusIndicator type={statusCheck(info.getValue())} />
                </div>
                <div>
                  <i>处理中</i>
                </div>
                <div className='mx-1'>
                  <IconButton
                    size='medium'
                    htmlAttributes={{
                      title: '取消处理任务',
                    }}
                    ariaLabel='取消任务按钮'
                    isClean
                    isDisabled={info.row.original.processingStatus}
                    onClick={() => {
                      cancelHandler(
                        info.row.original.name as string,
                        info.row.original.id as string,
                        info.row.original.fileSource as string
                      );
                    }}
                  >
                    <XMarkIconOutline />
                  </IconButton>
                </div>
              </div>
            );
          } else if (
            info.getValue() === 'Processing' &&
            info.row.original.processingProgress != undefined &&
            info.row.original.processingProgress < 100
          ) {
            return (
              <div className='cellClass'>
                <ProgressBar
                  heading='处理中 '
                  size='small'
                  value={info.row.original.processingProgress}
                ></ProgressBar>
                <div className='mx-1'>
                  <IconButton
                    size='medium'
                    htmlAttributes={{
                      title: '取消处理任务',
                    }}
                    ariaLabel='取消任务按钮'
                    isClean={true}
                    isDisabled={info.row.original.processingStatus}
                    onClick={() => {
                      cancelHandler(
                        info.row.original.name as string,
                        info.row.original.id as string,
                        info.row.original.fileSource as string
                      );
                    }}
                  >
                    <XMarkIconOutline />
                  </IconButton>
                </div>
              </div>
            );
          }
          return (
            <div className='cellClass flex! gap-1'>
              <div>
                <StatusIndicator type={statusCheck(info.getValue())} />
              </div>
              <div>{info.getValue()}</div>
            </div>
          );
        },
        header: () => <span>状态</span>,
        footer: (info) => info.column.id,
        filterFn: 'statusFilter' as any,
        size: 250,
        meta: {
          columnActions: {
            actions: [
              {
                title: (
                  <span className={`${statusFilter === 'All' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    全部文件
                  </span>
                ),
                onClick: () => {
                  setStatusFilter('All');
                  table.getColumn('status')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              },
              {
                title: (
                  <span className={`${statusFilter === 'Completed' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    <StatusIndicator type='success'></StatusIndicator> 已完成文件
                  </span>
                ),
                onClick: () => {
                  setStatusFilter('Completed');
                  table.getColumn('status')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              },
              {
                title: (
                  <span className={`${statusFilter === 'New' ? 'n-bg-palette-primary-bg-selected' : 'p-2'} p-2`}>
                    <StatusIndicator type='info'></StatusIndicator> 新建文件
                  </span>
                ),
                onClick: () => {
                  setStatusFilter('New');
                  table.getColumn('status')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              },
              {
                title: (
                  <span className={`${statusFilter === 'Failed' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    <StatusIndicator type='danger'></StatusIndicator> 失败文件
                  </span>
                ),
                onClick: () => {
                  setStatusFilter('Failed');
                  table.getColumn('status')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              },
            ],
            hasDefaultSortingActions: false,
          },
        },
      }),
      columnHelper.accessor((row) => row.uploadProgress, {
        id: 'uploadprogess',
        cell: (info: CellContext<CustomFile, string>) => {
          if (Number(info.getValue()) === 100 || info.row.original?.status === 'New') {
            return (
              <div className='flex! gap-1 items-center'>
                <Typography variant='body-medium'>
                  <StatusIndicator type='success' />
                </Typography>
                <Typography variant='body-medium'>已上传</Typography>
              </div>
            );
          } else if (info.row.original?.status === 'Uploading') {
            return <CustomProgressBar value={Number(info?.getValue())}></CustomProgressBar>;
          } else if (info.row.original?.status === 'Failed') {
            return (
              <div className='flex! gap-1 items-center'>
                <Typography variant='body-medium'>
                  <StatusIndicator type='danger' />
                </Typography>
                <Typography variant='body-medium'> 不可用</Typography>
              </div>
            );
          }
          return (
            <div className='flex! items-center gap-1'>
              <Typography variant='body-medium'>
                <StatusIndicator type='success' />
              </Typography>
              <Typography variant='body-medium'>已上传</Typography>
            </div>
          );
        },
        header: () => <span>上传状态</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row.size, {
        id: 'fileSize',
        cell: (info: CellContext<CustomFile, string>) => <i>{(Number(info?.getValue()) / 1000)?.toFixed(2)}</i>,
        header: () => <span>大小 (KB)</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row, {
        id: 'source',
        cell: (info) => {
          if (
            info.row.original.fileSource === 'youtube' ||
            info.row.original.fileSource === 'Wikipedia' ||
            info.row.original.fileSource === 'web-url'
          ) {
            return (
              <Flex>
                <span>
                  <TextLink
                    type='external'
                    href={info.row.original.sourceUrl}
                    htmlAttributes={{
                      target: '_blank',
                    }}
                  >
                    {info.row.original.fileSource}
                  </TextLink>
                </span>
              </Flex>
            );
          }
          return (
            <div>
              <span>{info.row.original.fileSource}</span>
            </div>
          );
        },
        header: () => <span>来源</span>,
        footer: (info) => info.column.id,
        filterFn: 'fileSourceFilter' as any,
        meta: {
          columnActions: {
            actions: [
              {
                title: (
                  <span className={`${fileSourceFilter === 'All' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    全部来源
                  </span>
                ),
                onClick: () => {
                  setFileSourceFilter('All');
                  table.getColumn('source')?.setFilterValue(true);
                },
              },
              ...Array.from(new Set(filesData.map((f) => f.fileSource))).map((t) => {
                return {
                  title: (
                    <span className={`${t === fileSourceFilter ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                      {t}
                    </span>
                  ),
                  onClick: () => {
                    setFileSourceFilter(t as string);
                    table.getColumn('source')?.setFilterValue(true);
                    skipPageResetRef.current = true;
                  },
                };
              }),
            ],
            hasDefaultSortingActions: false,
          },
        },
      }),
      columnHelper.accessor((row) => row, {
        id: 'type',
        cell: (info) => {
          return (
            <div>
              <span>{info.row.original.type}</span>
            </div>
          );
        },
        header: () => <span>类型</span>,
        footer: (info) => info.column.id,
        filterFn: 'fileTypeFilter' as any,
        meta: {
          columnActions: {
            actions: [
              {
                title: (
                  <span className={`${filetypeFilter === 'All' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    全部类型
                  </span>
                ),
                onClick: () => {
                  setFiletypeFilter('All');
                  table.getColumn('type')?.setFilterValue(true);
                },
              },
              ...Array.from(new Set(filesData.map((f) => f.type))).map((t) => {
                return {
                  title: (
                    <span className={`${t === filetypeFilter ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>{t}</span>
                  ),
                  onClick: () => {
                    setFiletypeFilter(t as string);
                    table.getColumn('type')?.setFilterValue(true);
                    skipPageResetRef.current = true;
                  },
                };
              }),
            ],
            hasDefaultSortingActions: false,
          },
        },
      }),
      columnHelper.accessor((row) => row.model, {
        id: 'model',
        cell: (info) => {
          const model = info.getValue();
          return <i>{capitalizeWithUnderscore(model)}</i>;
        },
        header: () => <span>模型</span>,
        footer: (info) => info.column.id,
        filterFn: 'llmTypeFilter' as any,
        meta: {
          columnActions: {
            actions: [
              {
                title: (
                  <span className={`${llmtypeFilter === 'All' ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>
                    全部
                  </span>
                ),
                onClick: () => {
                  setLLmtypeFilter('All');
                  table.getColumn('model')?.setFilterValue(true);
                  skipPageResetRef.current = true;
                },
              },
              ...Array.from(new Set([...llms, ...userLLMConfigs.map(c => c.model)])).map((m) => {
                return {
                  title: (
                    <span className={`${m === llmtypeFilter ? 'n-bg-palette-primary-bg-selected' : ''} p-2`}>{m}</span>
                  ),
                  onClick: () => {
                    setLLmtypeFilter(m);
                    table.getColumn('model')?.setFilterValue(true);
                    skipPageResetRef.current = true;
                  },
                };
              }),
            ],
            hasDefaultSortingActions: false,
          },
        },
      }),
      // columnHelper.accessor((row) => row.embedding_model, {
      //   id: 'embedding_model',
      //   cell: (info) => {
      //     const embedding_model = info.getValue();
      //     return <i>{embedding_model ?? ''}</i>;
      //   },
      //   header: () => <span>Embedding Model</span>,
      //   footer: (info) => info.column.id,
      // }),
      columnHelper.accessor((row) => row.nodesCount, {
        id: 'NodesCount',
        cell: (info) => {
          const hasNodeBreakDownValues =
            info.row.original.chunkNodeCount > 0 ||
            info.row.original.communityNodeCount > 0 ||
            info.row.original.entityNodeCount > 0;

          return (
            <Flex alignItems='center' flexDirection='row'>
              <i>{info.getValue()}</i>
              {hasNodeBreakDownValues &&
                (info.row.original.status === 'Completed' ||
                  info.row.original.status === 'Failed' ||
                  info.row.original.status === 'Cancelled') && (
                  <BreakDownPopOver file={info.row.original} isNodeCount={true} />
                )}
            </Flex>
          );
        },
        header: () => <span>节点</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row.relationshipsCount, {
        id: 'relationshipCount',
        cell: (info) => {
          const hasRelationsBreakDownValues =
            info.row.original.chunkRelCount > 0 ||
            info.row.original.communityRelCount > 0 ||
            info.row.original.entityEntityRelCount > 0;
          return (
            <Flex alignItems='center' flexDirection='row'>
              <i>{info.getValue()}</i>
              {hasRelationsBreakDownValues &&
                (info.row.original.status === 'Completed' ||
                  info.row.original.status === 'Failed' ||
                  info.row.original.status === 'Cancelled') && (
                  <BreakDownPopOver file={info.row.original} isNodeCount={false} />
                )}
            </Flex>
          );
        },
        header: () => <span>关系</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row.token_usage, {
        id: 'tokenUsage',
        cell: (info) => {
          const tokenUsage = info.getValue();
          return <i>{tokenUsage ?? 0}</i>;
        },
        header: () => <span>Token 用量</span>,
        footer: (info) => info.column.id,
      }),
      columnHelper.accessor((row) => row.status, {
        id: 'inspect',
        cell: (info) => (
          <>
            <IconButtonWithToolTip
              placement='right'
              text='图谱'
              size='large'
              label='图谱视图'
              disabled={info.getValue() === 'New' || info.getValue() === 'Uploading'}
              clean
              onClick={() => onInspect(info?.row?.original?.name as string)}
            >
              <ExploreIcon className='n-size-token-7' />
            </IconButtonWithToolTip>
            <IconButtonWithToolTip
              placement='left'
              text={copyRow ? '已复制' : '复制'}
              size='large'
              label='复制行'
              disabled={info.getValue() === 'Uploading'}
              clean
              onClick={() => {
                const copied = { ...info.row.original };
                delete copied.accessToken;
                handleCopy(copied);
              }}
            >
              <ClipboardDocumentIconSolid className={`${copyRow ? 'cursor-progress!' : 'cursor'} `} />
            </IconButtonWithToolTip>
            <IconButtonWithToolTip
              onClick={() => {
                onChunkView(info?.row?.original?.name as string);
              }}
              clean
              placement='left'
              label='chunktextaction'
              text='查看文本块'
              size='large'
              disabled={info.getValue() === 'Uploading' || info.getValue() === 'New'}
            >
              <DocumentTextIconSolid className='n-size-token-7' />
            </IconButtonWithToolTip>
          </>
        ),
        maxSize: 300,
        minSize: 180,
        header: () => <span>操作</span>,
        footer: (info) => info.column.id,
      }),
    ],
    [
      filesData.length,
      statusFilter,
      filetypeFilter,
      llmtypeFilter,
      fileSourceFilter,
      tagFilter,
      allTags,
      isReadOnlyUser,
      colorMode,
      copyRow,
      editingTagFile,
      editingFileName,
    ]
  );

  const table = useReactTable({
    data: filesData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onColumnFiltersChange: setColumnFilters,
    onRowSelectionChange: setRowSelection,
    filterFns: {
      statusFilter: (row, columnId, filterValue) => {
        if (statusFilter === 'All') {
          return row;
        }
        const value = filterValue ? row.original[columnId] === statusFilter : row.original[columnId];
        return value;
      },
      fileTypeFilter: (row) => {
        if (filetypeFilter === 'All') {
          return true;
        }
        return row.original.type === filetypeFilter;
      },
      fileSourceFilter: (row) => {
        if (fileSourceFilter === 'All') {
          return true;
        }
        return row.original.fileSource === fileSourceFilter;
      },
      llmTypeFilter: (row) => {
        if (llmtypeFilter === 'All') {
          return true;
        }
        return row.original.model === llmtypeFilter;
      },
      tagFilter: (row) => {
        if (tagFilter === 'All' || !tagFilter) {
          return true;
        }
        const tags = row.original.tags || [];
        return tags.includes(tagFilter);
      },
    },
    enableGlobalFilter: false,
    autoResetPageIndex: false,
    enableRowSelection: true,
    enableMultiRowSelection: true,
    getRowId: (row) => row.id,
    enableSorting: true,
    getSortedRowModel: getSortedRowModel(),
    // 服务器端分页 - 手动控制分页状态
    manualPagination: true,
    pageCount: Math.ceil(totalCount / serverPagination.limit),
    onPaginationChange: (updater) => {
      if (typeof updater === 'function') {
        const newState = updater({ pageIndex: 0, pageSize: serverPagination.limit });
        setServerPagination({ skip: newState.pageIndex * newState.pageSize, limit: newState.pageSize });
      } else {
        setServerPagination({ skip: updater.pageIndex * updater.pageSize, limit: updater.pageSize });
      }
    },
    state: {
      columnFilters,
      rowSelection,
      pagination: { pageIndex: Math.floor(serverPagination.skip / serverPagination.limit), pageSize: serverPagination.limit },
    },
  });

  useEffect(() => {
    skipPageResetRef.current = false;
  }, [filesData.length]);

  const handleFileUploadError = (error: AxiosError) => {
    // @ts-ignore
    const errorfile = decodeURI(error?.config?.url?.split('?')[0].split('/').at(-1));
    setProcessedCount((prev) => Math.max(prev - 1, 0));
    setFilesData((prevfiles) =>
      prevfiles.map((curfile) => (curfile.name === errorfile ? { ...curfile, status: 'Failed' } : curfile))
    );
  };

  const handleSmallFile = (item: SourceNode) => {
    subscribe(item.fileName, updatestatus, updateProgress).catch(handleFileUploadError);
  };

  const handleLargeFile = (item: SourceNode) => {
    triggerStatusUpdateAPI(item.fileName, updateStatusForLargeFiles);
  };
  useEffect(() => {
    const waitingQueue: CustomFile[] = JSON.parse(
      localStorage.getItem('waitingQueue') ?? JSON.stringify({ queue: [] })
    ).queue;
    const fetchFiles = async () => {
      try {
        setIsLoading(true);
        if (!userCredentials) {
          setIsLoading(false);
          return;
        }
        const res = await getSourceNodes(userCredentials, {
          skip: serverPagination.skip,
          limit: serverPagination.limit,
          sort_by: serverSorting.sort_by,
          sort_order: serverSorting.sort_order,
          search: debouncedSearch || undefined,
          status_filter: statusFilter && statusFilter !== 'All' ? statusFilter : undefined,
          tag_filter: tagFilter && tagFilter !== 'All' ? tagFilter : undefined,
        });
        getTokenLimits(userCredentials).catch((error) => {
          console.error('Failed to refresh token limits:', error);
        });
        if (!res.data) {
          throw new Error('请检查后端连接');
        }
        const stringified = waitingQueue.reduce((accu, f) => {
          const key = f.id;
          // @ts-ignore
          accu[key] = true;
          return accu;
        }, {});
        setRowSelection(stringified);
        if (res.data.status !== 'Failed') {
          // 更新总数
          setTotalCount(res.data.total ?? 0);
          const prefiles: CustomFile[] = [];
          if (res.data.data.length) {
            res.data.data.forEach((item) => {
              if (item.fileName != undefined && item.fileName.length) {
                const waitingFile =
                  waitingQueue.length && waitingQueue.find((f: CustomFile) => f.name === item.fileName);
                if (isFileCompleted(waitingFile as CustomFile, item)) {
                  setProcessedCount((prev) => calculateProcessedCount(prev, batchSize));
                  queue.remove((i) => i.name === item.fileName);
                }
                if (waitingFile && item.status === 'Completed') {
                  setProcessedCount((prev) => {
                    if (prev === batchSize) {
                      return batchSize - 1;
                    }
                    return prev + 1;
                  });
                  queue.remove((i) => i.name === item.fileName);
                }
                prefiles.push({
                  name: item?.fileName,
                  size: item?.fileSize ?? 0,
                  type: item?.fileType?.includes('.')
                    ? (item?.fileType?.substring(1)?.toUpperCase() ?? 'None')
                    : (item?.fileType?.toUpperCase() ?? 'None'),
                  nodesCount: item?.nodeCount ?? 0,
                  processingTotalTime: item?.processingTime ?? 'None',
                  relationshipsCount: item?.relationshipCount ?? 0,
                  status: waitingFile ? 'Waiting' : getFileSourceStatus(item),
                  model: item?.model ?? model,
                  id: !waitingFile ? uuidv4() : waitingFile.id,
                  sourceUrl: item?.url != 'None' && item?.url != '' ? item.url : '',
                  fileSource: item?.fileSource ?? 'None',
                  errorMessage: item?.errorMessage,
                  uploadProgress: item?.uploadprogress ?? 0,
                  language: item?.language ?? '',
                  processingProgress:
                    item?.processed_chunk != undefined &&
                    item?.total_chunks != undefined &&
                    !isNaN(Math.floor((item?.processed_chunk / item?.total_chunks) * 100))
                      ? Math.floor((item?.processed_chunk / item?.total_chunks) * 100)
                      : undefined,
                  accessToken: item?.accessToken ?? '',
                  retryOption: item.retry_condition ?? '',
                  retryOptionStatus: false,
                  chunkNodeCount: item.chunkNodeCount ?? 0,
                  chunkRelCount: item.chunkRelCount ?? 0,
                  entityNodeCount: item.entityNodeCount ?? 0,
                  entityEntityRelCount: item.entityEntityRelCount ?? 0,
                  communityNodeCount: item.communityNodeCount ?? 0,
                  communityRelCount: item.communityRelCount ?? 0,
                  createdAt: item.createdAt != undefined ? getParsedDate(item?.createdAt) : undefined,
                  token_usage: item.token_usage ?? 0,
                  embedding_model: item.embedding_model ?? '',
                  tags: item.tags ?? [],
                });
              }
            });
            res.data.data.forEach((item) => {
              if (isProcessingFileValid(item, userCredentials as UserCredentials)) {
                item.fileSize < largeFileSize ? handleSmallFile(item) : handleLargeFile(item);
              }
            });
          } else {
            queue.clear();
          }
          setIsLoading(false);
          setFilesData(prefiles);
        } else {
          throw new Error(res?.data?.error);
        }
        setIsLoading(false);
      } catch (error: any) {
        if (error instanceof Error) {
          showErrorToast(error.message);
        }

        setIsLoading(false);
        setConnectionStatus(false);
        setFilesData([]);
      }
    };
    if (connectionStatus) {
      fetchFiles();
    } else {
      setFilesData([]);
    }
  }, [connectionStatus, userCredentials, serverPagination.skip, serverPagination.limit, debouncedSearch, statusFilter, tagFilter]);

  useEffect(() => {
    const loadTags = async () => {
      try {
        const response = await getTagsAPI();
        if (response.status === 'Success' && response.data?.tags) {
          setAllTags(response.data.tags);
        }
      } catch (error) {
        // Silently fail - tags are optional
      }
    };
    if (connectionStatus) {
      loadTags();
    }
  }, [connectionStatus]);

  useEffect(() => {
    if (connectionStatus && filesData.length && onlyfortheFirstRender && !isReadOnlyUser) {
      const processingFilesCount = filesData.filter((f) => f.status === 'Processing').length;
      if (processingFilesCount) {
        if (processingFilesCount === 1) {
          setProcessedCount(1);
        }
        showNormalToast(`Files are in processing please wait till previous batch completes`);
      } else {
        const waitingQueue: CustomFile[] = JSON.parse(
          localStorage.getItem('waitingQueue') ?? JSON.stringify({ queue: [] })
        ).queue;
        if (waitingQueue.length) {
          props.handleGenerateGraph();
        }
      }
      onlyfortheFirstRender = false;
    }
  }, [connectionStatus, filesData.length, isReadOnlyUser]);

  const refreshFileData = useCallback(async () => {
    if (!userCredentials) {
      return;
    }
    try {
      const res = await getSourceNodes(userCredentials, {
        skip: serverPagination.skip,
        limit: serverPagination.limit,
        sort_by: serverSorting.sort_by,
        sort_order: serverSorting.sort_order,
        search: debouncedSearch || undefined,
        status_filter: statusFilter && statusFilter !== 'All' ? statusFilter : undefined,
        tag_filter: tagFilter && tagFilter !== 'All' ? tagFilter : undefined,
      });
      getTokenLimits(userCredentials).catch((error) => {
        console.error('Failed to refresh token limits:', error);
      });
      if (res.data && res.data.status !== 'Failed' && res.data.data.length) {
        // 更新总数
        setTotalCount(res.data.total ?? 0);
        // 重新构建文件列表（支持重命名后的更新）
        const updatedFiles: CustomFile[] = res.data.data
          .filter((item: SourceNode) => item.fileName != undefined && item.fileName.length)
          .map((item: SourceNode) => {
            const existingFile = filesData.find((f) => f.name === item.fileName);
            const isInQueue = queue.items.some((f) => f.name === item.fileName);

            if (existingFile) {
              // 更新现有文件
              return {
                ...existingFile,
                name: item.fileName,
                status: isInQueue ? 'Waiting' : getFileSourceStatus(item),
                nodesCount: item?.nodeCount ?? existingFile.nodesCount,
                relationshipsCount: item?.relationshipCount ?? existingFile.relationshipsCount,
                processingTotalTime: item?.processingTime ?? existingFile.processingTotalTime,
                token_usage: item.token_usage ?? existingFile.token_usage ?? 0,
                tags: item.tags ?? existingFile.tags ?? [],
              };
            }
            // 新文件（可能是重命名后的）
            return {
              name: item?.fileName,
              size: item?.fileSize ?? 0,
              type: item?.fileType?.includes('.')
                ? (item?.fileType?.substring(1)?.toUpperCase() ?? 'None')
                : (item?.fileType?.toUpperCase() ?? 'None'),
              nodesCount: item?.nodeCount ?? 0,
              processingTotalTime: item?.processingTime ?? 'None',
              relationshipsCount: item?.relationshipCount ?? 0,
              status: isInQueue ? 'Waiting' : getFileSourceStatus(item),
              model: item?.model ?? model,
              id: uuidv4(),
              sourceUrl: item?.url != 'None' && item?.url != '' ? item.url : '',
              fileSource: item?.fileSource ?? 'None',
              errorMessage: item?.errorMessage,
              uploadProgress: item?.uploadprogress ?? 0,
              language: item?.language ?? '',
              processingProgress:
                item?.processed_chunk != undefined &&
                item?.total_chunks != undefined &&
                !isNaN(Math.floor((item?.processed_chunk / item?.total_chunks) * 100))
                  ? Math.floor((item?.processed_chunk / item?.total_chunks) * 100)
                  : undefined,
              accessToken: item?.accessToken ?? '',
              retryOption: item.retry_condition ?? '',
              retryOptionStatus: false,
              chunkNodeCount: item.chunkNodeCount ?? 0,
              chunkRelCount: item.chunkRelCount ?? 0,
              entityNodeCount: item.entityNodeCount ?? 0,
              entityEntityRelCount: item.entityEntityRelCount ?? 0,
              communityNodeCount: item.communityNodeCount ?? 0,
              communityRelCount: item.communityRelCount ?? 0,
              createdAt: item.createdAt != undefined ? getParsedDate(item?.createdAt) : undefined,
              token_usage: item.token_usage ?? 0,
              embedding_model: item.embedding_model ?? '',
              tags: item.tags ?? [],
            };
          });

        setFilesData(updatedFiles);
        setRowSelection((prev) => {
          const updated = { ...prev };
          updatedFiles.forEach((file) => {
            if (file?.status === 'Cancelled' && updated[file.id]) {
              delete updated[file.id];
            }
          });
          return updated;
        });
      }
    } catch (error) {
      console.error('Refresh failed:', error);
    }
  }, [userCredentials, filesData, queue, setFilesData, setRowSelection, model, serverPagination.skip, serverPagination.limit, debouncedSearch, statusFilter, tagFilter]);

  useEffect(() => {
    refreshFileDataRef.current = refreshFileData;
  }, [refreshFileData]);

  const cancelQueue = async () => {
    if (queue.isEmpty()) {
      showNormalToast('没有文件在队列中可取消');
      return;
    }

    setIsCancellingQueue(true);
    try {
      const queuedFileNames = queue.items.map((f) => f.name as string).filter(Boolean);
      const queuedFileSources = queue.items.map((f) => f.fileSource as string).filter(Boolean);
      const res = await cancelAPI(queuedFileNames, queuedFileSources);

      if (res.data.status === 'Success') {
        queue.clear();
        await refreshFileData();

        showNormalToast(`成功取消 ${queuedFileNames.length} 个等待中的文件`);
      } else {
        throw new Error(res.data.error || '取消队列失败');
      }
    } catch (err) {
      if (err instanceof Error) {
        showErrorToast(`取消队列失败：${err.message}`);
      }
    } finally {
      setIsCancellingQueue(false);
    }
  };

  const cancelHandler = async (fileName: string, id: string, fileSource: string) => {
    setFilesData((prevfiles) =>
      prevfiles.map((curfile) => {
        if (curfile.id === id) {
          return {
            ...curfile,
            processingStatus: true,
          };
        }
        return curfile;
      })
    );
    try {
      const res = await cancelAPI([fileName], [fileSource]);
      if (res.data.status === 'Success') {
        setFilesData((prevfiles) =>
          prevfiles.map((curfile) => {
            if (curfile.id === id) {
              return {
                ...curfile,
                status: 'Cancelled',
                processingStatus: false,
              };
            }
            return curfile;
          })
        );
        setRowSelection((prev) => {
          const updated = { ...prev };
          delete updated[id];
          return updated;
        });
        setProcessedCount((prev) => {
          if (prev == batchSize) {
            return batchSize - 1;
          }
          return prev + 1;
        });
        queue.remove((i) => i.name === fileName);
      } else {
        let errorobj = { error: res.data.error, message: res.data.message, fileName };
        throw new Error(JSON.stringify(errorobj));
      }
    } catch (err) {
      setFilesData((prevfiles) =>
        prevfiles.map((curfile) => {
          if (curfile.id === id) {
            return {
              ...curfile,
              processingStatus: false,
            };
          }
          return curfile;
        })
      );
      if (err instanceof Error) {
        const error = JSON.parse(err.message);
        if (Object.keys(error).includes('fileName')) {
          const { message } = error;
          showErrorToast(message);
        }
      }
    }
  };

  const updatestatus = (i: statusupdate) => {
    const { file_name } = i;
    const {
      fileName,
      nodeCount = 0,
      relationshipCount = 0,
      processingTime = 0,
      model,
      status,
      processed_chunk = 0,
      total_chunks,
      chunkNodeCount,
      entityNodeCount,
      communityNodeCount,
      chunkRelCount,
      entityEntityRelCount,
      communityRelCount,
      token_usage,
      embedding_model,
    } = file_name;
    if (fileName && total_chunks) {
      setFilesData((prevfiles) =>
        prevfiles.map((curfile) => {
          if (curfile.name == fileName) {
            return {
              ...curfile,
              status: status,
              nodesCount: nodeCount,
              relationshipsCount: relationshipCount,
              model: model,
              processingTotalTime: processingTime?.toFixed(2),
              processingProgress: Math.floor((processed_chunk / total_chunks) * 100),
              chunkNodeCount: chunkNodeCount ?? 0,
              entityNodeCount: entityNodeCount ?? 0,
              communityNodeCount: communityNodeCount ?? 0,
              chunkRelCount: chunkRelCount ?? 0,
              entityEntityRelCount: entityEntityRelCount ?? 0,
              communityRelCount: communityRelCount ?? 0,
              token_usage: token_usage ?? 0,
              embedding_model: embedding_model ?? '',
            };
          }
          return curfile;
        })
      );
      setProcessedCount((prev) => {
        if (prev == batchSize) {
          return batchSize - 1;
        }
        return prev + 1;
      });
      queue.remove((i) => i.name === fileName);
    }
  };

  const updateProgress = (i: statusupdate) => {
    const { file_name } = i;
    const {
      fileName,
      nodeCount = 0,
      relationshipCount = 0,
      status,
      processed_chunk = 0,
      total_chunks,
      chunkNodeCount,
      entityNodeCount,
      communityNodeCount,
      chunkRelCount,
      entityEntityRelCount,
      communityRelCount,
      token_usage,
      embedding_model,
    } = file_name;
    if (fileName && total_chunks) {
      setFilesData((prevfiles) =>
        prevfiles.map((curfile) => {
          if (curfile.name == fileName) {
            return {
              ...curfile,
              status: status,
              nodesCount: nodeCount,
              relationshipsCount: relationshipCount,
              processingProgress: Math.floor((processed_chunk / total_chunks) * 100),
              chunkNodeCount: chunkNodeCount ?? 0,
              entityNodeCount: entityNodeCount ?? 0,
              communityNodeCount: communityNodeCount ?? 0,
              chunkRelCount: chunkRelCount ?? 0,
              entityEntityRelCount: entityEntityRelCount ?? 0,
              communityRelCount: communityRelCount ?? 0,
              token_usage: token_usage ?? 0,
              embedding_model: embedding_model ?? '',
            };
          }
          return curfile;
        })
      );
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      getSelectedRows: () => table.getSelectedRowModel().rows.map((r) => r.original),
    }),
    [table]
  );

  useEffect(() => {
    setSelectedRows(table.getSelectedRowModel().rows.map((i) => i.id));
  }, [table.getSelectedRowModel()]);

  return (
    <>
      {filesData ? (
        <>
          <DataGrid
            ref={tableRef}
            isResizable={true}
            tableInstance={table}
            styling={{
              borderStyle: 'all-sides',
              hasZebraStriping: true,
              headerStyle: 'clean',
            }}
            isLoading={isLoading}
            rootProps={{
              className: 'absolute inset-y-0 left-10 filetable',
            }}
            components={{
              Body: () => (
                <DataGridComponents.Body
                  innerProps={{
                    className: colorMode == 'dark' ? 'tbody-dark' : 'tbody-light',
                  }}
                />
              ),
              TableResults: () => {
                if (connectionStatus && !isAuthenticated && !isLoading && filesData.length === 0) {
                  return (
                    <DataGridComponents.TableResults>
                      <Flex flexDirection='row' gap='0' alignItems='center'>
                        <span>
                          <InformationCircleIconOutline className='n-size-token-6' />
                        </span>
                        {` 似乎您尚未导入任何数据。开始构建知识图谱前，请登录主应用程序。`}
                        <span></span>
                      </Flex>
                    </DataGridComponents.TableResults>
                  );
                } else if (connectionStatus) {
                  const queueSize = queue.size();
                  return (
                    <DataGridComponents.TableResults>
                      <Flex flexDirection='row' gap='4' alignItems='center' flexWrap='wrap'>
                        {/* 搜索框 */}
                        <Flex flexDirection='row' gap='2' alignItems='center'>
                          <input
                            type='text'
                            value={searchQuery}
                            onChange={(e) => {
                              setSearchQuery(e.target.value);
                            }}
                            placeholder='搜索文件名...'
                            className='px-2 py-1 text-sm border border-palette-neutral-border rounded bg-palette-neutral-bg-default focus:outline-none focus:border-palette-primary-border w-[180px]'
                          />
                        </Flex>

                        {/* 总数显示 */}
                        <Typography variant='body-small' className='text-palette-neutral-fg-weak'>
                          共 {totalCount} 个文件
                        </Typography>

                        {queueSize > 0 && (
                          <Flex
                            flexDirection='row'
                            gap='2'
                            alignItems='center'
                            className={`${isCancellingQueue ? 'opacity-50' : 'animate-pulse'} bg-palette-warning-bg-weak rounded-md px-3 py-2 border border-palette-warning-border`}
                          >
                            <InformationCircleIconOutline className='n-size-token-5 text-palette-warning-text' />
                            <Typography variant='body-medium' className='font-semibold text-palette-warning-text'>
                              {isCancellingQueue
                                ? '正在取消等待队列中的文件...'
                                : `${queueSize} 个文件在队列中等待`}
                            </Typography>
                            {!isReadOnlyUser && (
                              <IconButtonWithToolTip
                                placement='right'
                                text={isCancellingQueue ? '正在取消...' : '取消所有等待中的文件'}
                                size='small'
                                label='Cancel Queue'
                                clean
                                disabled={isCancellingQueue}
                                onClick={cancelQueue}
                              >
                                <XMarkIconOutline className='n-size-token-4' />
                              </IconButtonWithToolTip>
                            )}
                          </Flex>
                        )}
                        <Flex flexDirection='row' gap='2' alignItems='center' className='ml-auto'>
                          <Button
                            size='small'
                            onClick={() => setTagManagerOpen(true)}
                          >
                            标签管理
                          </Button>
                        </Flex>
                      </Flex>
                    </DataGridComponents.TableResults>
                  );
                }
                return <DataGridComponents.TableResults></DataGridComponents.TableResults>;
              },
              PaginationNumericButton: ({ isSelected, innerProps, ...restProps }) => {
                return (
                  <DataGridComponents.PaginationNumericButton
                    {...restProps}
                    isSelected={isSelected}
                    innerProps={{
                      ...innerProps,
                      style: {
                        ...(isSelected && {
                          backgroundSize: '200% auto',
                          borderRadius: '10px',
                        }),
                      },
                    }}
                  />
                );
              },
            }}
            isKeyboardNavigable={false}
          />
          <TagManager
            open={tagManagerOpen}
            onClose={() => setTagManagerOpen(false)}
            onTagsChange={() => {
              getTagsAPI().then((res) => {
                if (res.status === 'Success' && res.data?.tags) {
                  setAllTags(res.data.tags);
                }
              });
            }}
          />
          {editingTagFile && editingTagRect && (
            <FileTagEditor
              fileName={editingTagFile}
              currentTags={filesData.find((f) => f.name === editingTagFile)?.tags ?? []}
              allTags={allTags}
              onSave={refreshFileData}
              onClose={() => {
                setEditingTagFile(null);
                setEditingTagRect(null);
              }}
              anchorRect={editingTagRect}
            />
          )}
          {editingFileName && (
            <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50'>
              <div className='bg-palette-neutral-bg-default rounded-lg shadow-xl p-4 w-[400px]'>
                <h3 className='text-lg font-medium mb-4'>重命名文件</h3>
                <input
                  type='text'
                  value={editingFileNameValue}
                  onChange={(e) => setEditingFileNameValue(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      const newName = editingFileNameValue.trim();
                      if (newName && newName !== editingFileName) {
                        try {
                          const res = await renameDocumentAPI(editingFileName, newName);
                          if (res.status === 'Success') {
                            showNormalToast('重命名成功');
                            await refreshFileData();
                          } else {
                            showErrorToast(res.message || res.error || '重命名失败');
                          }
                        } catch (error) {
                          showErrorToast('重命名失败');
                        }
                      }
                      setEditingFileName(null);
                    } else if (e.key === 'Escape') {
                      setEditingFileName(null);
                    }
                  }}
                  autoFocus
                  className='w-full px-3 py-2 border border-palette-neutral-border-strong rounded bg-palette-neutral-bg-default focus:outline-none focus:border-palette-primary-border'
                  placeholder='输入新文件名'
                />
                <div className='flex justify-end gap-2 mt-4'>
                  <Button onClick={() => setEditingFileName(null)}>取消</Button>
                  <Button
                    onClick={async () => {
                      const newName = editingFileNameValue.trim();
                      if (newName && newName !== editingFileName) {
                        try {
                          const res = await renameDocumentAPI(editingFileName, newName);
                          if (res.status === 'Success') {
                            showNormalToast('重命名成功');
                            await refreshFileData();
                          } else {
                            showErrorToast(res.message || res.error || '重命名失败');
                          }
                        } catch (error) {
                          showErrorToast('重命名失败');
                        }
                      }
                      setEditingFileName(null);
                    }}
                  >
                    确定
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}
    </>
  );
};

export default React.memo(forwardRef(FileTable));
