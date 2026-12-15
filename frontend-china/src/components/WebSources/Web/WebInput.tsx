import { useState, useCallback } from 'react';
import { FormControl, InputLabel, MenuItem, Select, SelectChangeEvent } from '@mui/material';
import { webLinkValidation } from '../../../utils/Utils';
import useSourceInput from '../../../hooks/useSourceInput';
import CustomSourceInput from '../CustomSourceInput';
import { ScanProps } from '../../../types';

export default function WebInput({
  setIsLoading,
  loading,
}: {
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  loading: boolean;
}) {
  const [crawlDepth, setCrawlDepth] = useState<number>(0);
  const [maxPages, setMaxPages] = useState<number>(50);

  const {
    inputVal,
    onChangeHandler,
    onBlurHandler,
    submitHandler,
    status,
    setStatus,
    statusMessage,
    isFocused,
    isValid,
    onClose,
    onPasteHandler,
  } = useSourceInput(webLinkValidation, setIsLoading, 'web-url');

  const handleSubmit = useCallback(
    (url: string) => {
      const extraParams: Partial<ScanProps> = {};
      if (crawlDepth > 0) {
        extraParams.crawl_depth = crawlDepth;
        extraParams.max_pages = maxPages;
      }
      submitHandler(url, extraParams);
    },
    [submitHandler, crawlDepth, maxPages]
  );

  return (
    <div className='flex! flex-col gap-4'>
      <CustomSourceInput
        onCloseHandler={onClose}
        isFocused={isFocused}
        isValid={isValid}
        disabledCheck={Boolean(loading)}
        label='网站链接'
        placeHolder='https://docs.staruml.io/'
        value={inputVal}
        onChangeHandler={onChangeHandler}
        onBlurHandler={onBlurHandler}
        submitHandler={handleSubmit}
        setStatus={setStatus}
        status={status}
        statusMessage={statusMessage}
        id='网站链接'
        onPasteHandler={onPasteHandler}
      />
      <div className='flex! flex-row gap-4 items-center'>
        <FormControl size='small' sx={{ minWidth: 150 }}>
          <InputLabel>爬取深度</InputLabel>
          <Select<number>
            value={crawlDepth}
            label='爬取深度'
            onChange={(e: SelectChangeEvent<number>) => setCrawlDepth(e.target.value as number)}
          >
            <MenuItem value={0}>仅当前页面</MenuItem>
            <MenuItem value={1}>深度 1（推荐）</MenuItem>
            <MenuItem value={2}>深度 2</MenuItem>
            <MenuItem value={3}>深度 3</MenuItem>
          </Select>
        </FormControl>
        {crawlDepth > 0 && (
          <FormControl size='small' sx={{ minWidth: 150 }}>
            <InputLabel>最大页面数</InputLabel>
            <Select<number>
              value={maxPages}
              label='最大页面数'
              onChange={(e: SelectChangeEvent<number>) => setMaxPages(e.target.value as number)}
            >
              <MenuItem value={20}>20 页</MenuItem>
              <MenuItem value={50}>50 页</MenuItem>
              <MenuItem value={100}>100 页</MenuItem>
              <MenuItem value={200}>200 页</MenuItem>
            </Select>
          </FormControl>
        )}
      </div>
    </div>
  );
}