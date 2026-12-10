import {
  useReactTable,
  getCoreRowModel,
  createColumnHelper,
  getFilteredRowModel,
  getPaginationRowModel,
} from '@tanstack/react-table';
import { capitalize } from '../../utils/Utils';
import { useContext, useMemo, useRef } from 'react';
import { Banner, Box, DataGrid, DataGridComponents, Flex, IconButton, Popover, Typography } from '@neo4j-ndl/react';
import { multimodelmetric } from '../../types';
import { ThemeWrapperContext } from '../../context/ThemeWrapper';
import { InformationCircleIconOutline } from '@neo4j-ndl/react/icons';
import NotAvailableMetric from './NotAvailableMetric';

export default function MultiModeMetrics({
  data,
  metricsLoading,
  error,
  isWithAdditionalMetrics,
}: {
  data: multimodelmetric[];
  metricsLoading: boolean;
  error: string;
  isWithAdditionalMetrics: boolean | null;
}) {
  const { colorMode } = useContext(ThemeWrapperContext);
  const tableRef = useRef<HTMLDivElement>(null);
  const columnHelper = createColumnHelper<multimodelmetric>();
  const columns = useMemo(
    () => [
      columnHelper.accessor((row) => row.mode, {
        id: 'Mode',
        cell: (info) => {
          const metric = info.getValue();
          const capitilizedMetric = metric.includes('_')
            ? metric
                .split('_')
                .map((w) => capitalize(w))
                .join(' ')
            : capitalize(metric);
          return (
            <div className='textellipsis'>
              <span title={metric}>{capitilizedMetric}</span>
            </div>
          );
        },
        header: () => <span>模式</span>,
        footer: (info) => info.column.id,
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.answer_relevancy as number, {
        id: '回答相关性',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>相关性</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答是否紧扣问题。计算回答与同问题下合理回答变体在嵌入空间的平均相似度。范围 0~1，越高说明回答越切题。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.faithfulness as number, {
        id: '忠实度',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>忠实</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答是否忠实于检索到的上下文，检测模型幻觉。将回答拆分为声明，逐一验证上下文是否支持，计算被支持的声明占比。范围 0~1，越接近 1 说明回答越无编造。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.context_entity_recall as number, {
        id: '实体召回得分',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>上下文</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量检索上下文是否包含标准答案中的关键实体（人名、地名、术语等）。计算上下文中找到的标准答案实体数占实体总数的比例。范围 0~1，越高说明检索覆盖越全面。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.semantic_score as number, {
        id: '语义得分',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>语义</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答与标准答案在语义空间中的相似度。使用嵌入模型将回答和标准答案编码为向量，计算余弦相似度。范围 0~1，越接近 1 说明语义越一致。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.rouge_score as number, {
        id: 'ROUGE得分',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>ROUGE</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答与标准答案的字面重合程度（n-gram 匹配）。基于文本级别的精确匹配，语义相同但表述不同也会得低分。范围 0~1，越接近 1 说明文本重叠越多。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
        maxSize: 150,
      }),
    ],
    []
  );

  const columnswithoutSemanticAndRougeScores = useMemo(
    () => [
      columnHelper.accessor((row) => row.mode, {
        id: 'Mode',
        cell: (info) => {
          const metric = info.getValue();
          const capitilizedMetric = metric.includes('_')
            ? metric
                .split('_')
                .map((w) => capitalize(w))
                .join(' ')
            : capitalize(metric);
          return (
            <div className='textellipsis'>
              <span title={metric}>{capitilizedMetric}</span>
            </div>
          );
        },
        header: () => <span>模式</span>,
        footer: (info) => info.column.id,
        maxSize: 150,
      }),
      columnHelper.accessor((row) => row.answer_relevancy as number, {
        id: '回答相关性',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>相关性</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答是否紧扣问题。计算回答与同问题下合理回答变体在嵌入空间的平均相似度。范围 0~1，越高说明回答越切题。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
      }),
      columnHelper.accessor((row) => row.faithfulness as number, {
        id: '忠实度',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>忠实</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量回答是否忠实于检索到的上下文，检测模型幻觉。将回答拆分为声明，逐一验证上下文是否支持，计算被支持的声明占比。范围 0~1，越接近 1 说明回答越无编造。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
      }),
      columnHelper.accessor((row) => row.context_entity_recall as number, {
        id: '实体召回得分',
        cell: (info) => {
          const value = isNaN(info.getValue()) ? 'N.A' : info.getValue()?.toFixed(2);
          if (value === 'N.A') {
            return <NotAvailableMetric />;
          }
          return <Typography variant='body-medium'>{value}</Typography>;
        },
        header: () => (
          <Flex flexDirection='row' alignItems='center'>
            <span>上下文</span>
            <Popover placement='top-middle-bottom-middle' hasAnchorPortal={true}>
              <Popover.Trigger hasButtonWrapper>
                <IconButton size='small' isClean ariaLabel='infoicon'>
                  <InformationCircleIconOutline />
                </IconButton>
              </Popover.Trigger>
              <Popover.Content className='p-2'>
                <Typography variant='body-small'>
                  衡量检索上下文是否包含标准答案中的关键实体（人名、地名、术语等）。计算上下文中找到的标准答案实体数占实体总数的比例。范围 0~1，越高说明检索覆盖越全面。
                </Typography>
              </Popover.Content>
            </Popover>
          </Flex>
        ),
      }),
    ],
    []
  );
  const config = useMemo(
    () => ({
      data,
      columns: !isWithAdditionalMetrics ? columnswithoutSemanticAndRougeScores : columns,
      getCoreRowModel: getCoreRowModel(),
      getFilteredRowModel: getFilteredRowModel(),
      getPaginationRowModel: getPaginationRowModel(),
      enableGlobalFilter: false,
      autoResetPageIndex: false,
      enableColumnResizing: true,
      enableRowSelection: true,
      enableMultiRowSelection: true,
      enableSorting: false,
    }),
    [isWithAdditionalMetrics]
  );
  const table = useReactTable(config);

  return (
    <Box>
      {error?.trim() != '' ? (
        <Banner type='danger' usage='inline'>
          {error}
        </Banner>
      ) : (
        <div className={isWithAdditionalMetrics === false ? 'flex justify-center items-center' : ''}>
          <DataGrid
            ref={tableRef}
            isResizable={true}
            tableInstance={table}
            styling={{
              borderStyle: 'all-sides',
              hasZebraStriping: true,
              headerStyle: 'clean',
            }}
            isAutoResizingColumns={true}
            isLoading={metricsLoading}
            // rootProps={{ className: isWithAdditionalMetrics === false ? 'w-[465px]!' : 'auto' }}
            components={{
              Body: () => (
                <DataGridComponents.Body
                  innerProps={{
                    className: colorMode == 'dark' ? 'tbody-dark' : 'tbody-light',
                  }}
                />
              ),
              Navigation: null,
            }}
            isKeyboardNavigable={false}
          />
        </div>
      )}
    </Box>
  );
}
