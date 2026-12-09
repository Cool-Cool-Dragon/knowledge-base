import { Box, Flex } from '@neo4j-ndl/react';
import Markdown from 'react-markdown';
import ButtonWithToolTip from '../../UI/ButtonWithToolTip';
import { useCredentials } from '../../../context/UserCredentials';
import { useState } from 'react';

export default function VectorIndexMisMatchAlert({
  recreateVectorIndex,
  isVectorIndexAlreadyExists,
  userVectorIndexDimension,
  chunksExists,
  applicationDimension,
}: {
  recreateVectorIndex: () => Promise<void>;
  isVectorIndexAlreadyExists: boolean;
  userVectorIndexDimension?: number;
  chunksExists: boolean;
  applicationDimension?: number;
}) {
  const { userCredentials } = useCredentials();
  const [vectorIndexLoading, setVectorIndexLoading] = useState<boolean>(false);

  return (
    <Flex>
      <Box>
        <div className='whitespace-pre-wrap'>
          <Markdown>
            {isVectorIndexAlreadyExists
              ? `**向量索引不兼容**
现有的 Neo4j 向量索引维度（${userVectorIndexDimension}）与本应用支持的维度（${applicationDimension}）不兼容。
要继续操作，请选择以下选项之一：
1.**重新创建向量索引：** 点击「重新创建向量索引」以生成兼容的向量索引。
2.**使用不同的实例：** 连接到具有兼容向量索引配置的 Neo4j 实例  `
              : chunksExists
                ? `向量索引对于执行高效的相似性搜索至关重要。没有它，部分数据块将无法被基于语义的查询检索到。创建向量索引可以让您快速准确地找到相关信息，充分发挥数据的潜力。`
                : ''}
          </Markdown>
        </div>
      </Box>
      <div className='n-size-full n-flex n-flex-col n-items-center n-justify-center'>
        <ButtonWithToolTip
          text={
            userCredentials === null
              ? '创建索引前请建立连接'
              : '创建支持的向量索引'
          }
          label='创建向量索引'
          placement='top'
          loading={vectorIndexLoading}
          onClick={async () => {
            setVectorIndexLoading(true);
            await recreateVectorIndex();
            setVectorIndexLoading(false);
          }}
          className='w-full!'
          color='danger'
          disabled={userCredentials === null}
        >
          {isVectorIndexAlreadyExists ? '重新创建向量索引' : '创建向量索引'}
        </ButtonWithToolTip>
      </div>
    </Flex>
  );
}
