import { Dialog, Typography } from '@neo4j-ndl/react';
import weblogo from '../../assets/images/web.svg';
import webdarkmode from '../../assets/images/web-darkmode.svg';
import { useContext, useState } from 'react';
import WebInput from './Web/WebInput';
import { ThemeWrapperContext } from '../../context/ThemeWrapper';

export default function WebSourceModal({
  open,
  closeHandler,
}: {
  open: boolean;
  closeHandler: () => void;
}) {
  const themeUtils = useContext(ThemeWrapperContext);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  return (
    <Dialog
      isOpen={open}
      onClose={() => {
        setIsLoading(false);
        closeHandler();
      }}
    >
      <Dialog.Header>
        <div className='flex! flex-row pb-6 items-center mb-2'>
          <img
            src={themeUtils.colorMode === 'dark' ? webdarkmode : weblogo}
            style={{ width: 95, height: 95, marginRight: 10 }}
            loading='lazy'
            alt='web-source-logo'
          />
          <div className='flex flex-col'>
            <Typography variant='h2'>网页来源</Typography>
            <Typography variant='body-medium' className='mb-2'>
              输入任意网址提取网页内容为知识图谱
            </Typography>
          </div>
        </div>
      </Dialog.Header>
      <Dialog.Content>
        <WebInput loading={isLoading} setIsLoading={setIsLoading} />
      </Dialog.Content>
    </Dialog>
  );
}
