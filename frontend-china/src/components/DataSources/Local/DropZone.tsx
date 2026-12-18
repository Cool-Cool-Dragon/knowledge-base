import { Dropzone, Flex, SpotlightTarget, Typography } from '@neo4j-ndl/react';
import { useState, FunctionComponent, useEffect, useRef } from 'react';
import Loader from '../../../utils/Loader';
import { v4 as uuidv4 } from 'uuid';
import { useCredentials } from '../../../context/UserCredentials';
import { useFileContext } from '../../../context/UsersFiles';
import { CustomFile, CustomFileBase } from '../../../types';
import { buttonCaptions, chunkSize } from '../../../utils/Constants';
import { InformationCircleIconOutline } from '@neo4j-ndl/react/icons';
import { IconButtonWithToolTip } from '../../UI/IconButtonToolTip';
import { uploadAPI } from '../../../utils/FileAPI';
import { showErrorToast, showSuccessToast, showNormalToast } from '../../../utils/Toasts';
import { getEmbeddingModel } from '../../../utils/EmbeddingConfigUtils';

const busyStatuses = ['上传中', '处理中', '等待中'];

const DropZone: FunctionComponent = () => {
  const { filesData, setFilesData, model } = useFileContext();
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isClicked, setIsClicked] = useState<boolean>(false);
  const { userCredentials } = useCredentials();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const uploadStatsRef = useRef({ total: 0, success: 0, failed: 0 });
  const onDropHandler = (f: Partial<globalThis.File>[]) => {
    setIsClicked(true);
    setSelectedFiles(f.map((f) => f as File));
    setIsLoading(false);
    if (f.length) {
      const defaultValues: CustomFileBase = {
        processingTotalTime: 0,
        status: 'None',
        nodesCount: 0,
        relationshipsCount: 0,
        model: model,
        fileSource: '本地文件',
        uploadProgress: 0,
        processingProgress: undefined,
        retryOptionStatus: false,
        retryOption: '',
        chunkNodeCount: 0,
        chunkRelCount: 0,
        entityNodeCount: 0,
        entityEntityRelCount: 0,
        communityNodeCount: 0,
        communityRelCount: 0,
        createdAt: new Date(),
        token_usage: 0,
        embedding_model: getEmbeddingModel(),
      };

      const copiedFilesData: CustomFile[] = [...filesData];
      const skippedFileNames: string[] = [];
      for (let index = 0; index < f.length; index++) {
        const file = f[index];
        const filedataIndex = copiedFilesData.findIndex((filedataitem) => filedataitem?.name === file?.name);
        if (filedataIndex == -1) {
          copiedFilesData.unshift({
            name: file.name,
            // @ts-ignore
            type: `${file.name.substring(file.name.lastIndexOf('.') + 1, file.name.length).toUpperCase()}`,
            size: file.size,
            uploadProgress: file.size && file?.size < chunkSize ? 100 : 0,
            id: uuidv4(),
            ...defaultValues,
          });
        } else if (busyStatuses.includes(copiedFilesData[filedataIndex].status)) {
          skippedFileNames.push(file.name as string);
        } else {
          const tempFileData = copiedFilesData[filedataIndex];
          copiedFilesData.splice(filedataIndex, 1);
          copiedFilesData.unshift({
            ...tempFileData,
            status: defaultValues.status,
            nodesCount: defaultValues.nodesCount,
            relationshipsCount: defaultValues.relationshipsCount,
            processingTotalTime: defaultValues.processingTotalTime,
            model: defaultValues.model,
            fileSource: defaultValues.fileSource,
            processingProgress: defaultValues.processingProgress,
            token_usage: defaultValues.token_usage,
            embedding_model: defaultValues.embedding_model,
          });
        }
      }
      if (skippedFileNames.length) {
        showNormalToast(
          `${skippedFileNames.join(', ')} ${skippedFileNames.length > 1 ? '正在' : '正在'}处理中。请等待处理完成后再重新上传。`
        );
      }
      setFilesData(copiedFilesData);
    }
  };
  useEffect(() => {
    if (selectedFiles.length > 0) {
      // Initialize upload stats for batch upload
      uploadStatsRef.current = { total: selectedFiles.length, success: 0, failed: 0 };

      for (let index = 0; index < selectedFiles.length; index++) {
        const file = selectedFiles[index];
        if (filesData[index]?.status == 'None' && isClicked) {
          uploadFileInChunks(file, filesData[index].id);
        }
      }
    }
  }, [selectedFiles]);

  const uploadFileInChunks = (file: File, uploadId: string) => {
    const totalChunks = Math.ceil(file.size / chunkSize);
    const chunkProgressIncrement = 100 / totalChunks;
    let chunkNumber = 1;
    let start = 0;
    let end = chunkSize;
    const uploadNextChunk = async () => {
      if (chunkNumber <= totalChunks) {
        const chunk = file.slice(start, end);
        const formData = new FormData();
        formData.append('file', chunk);
        formData.append('chunkNumber', chunkNumber.toString());
        formData.append('totalChunks', totalChunks.toString());
        formData.append('originalname', file.name);
        formData.append('uploadId', uploadId);
        formData.append('model', model);
        for (const key in userCredentials) {
          formData.append(key, userCredentials[key]);
        }
        setIsLoading(true);
        setFilesData((prevfiles) =>
          prevfiles.map((curfile) => {
            if (curfile.name == file.name) {
              return {
                ...curfile,
                status: '上传中',
              };
            }
            return curfile;
          })
        );
        try {
          const apiResponse = await uploadAPI(chunk, model, chunkNumber, totalChunks, file.name, uploadId);
          if (apiResponse?.status === 'Failed') {
            throw new Error(`message:${apiResponse.data.message},fileName:${apiResponse.data.file_name}`);
          } else {
            if (apiResponse.data) {
              setFilesData((prevfiles) =>
                prevfiles.map((curfile) => {
                  if (curfile.name == file.name) {
                    return {
                      ...curfile,
                      uploadProgress: Math.ceil(chunkNumber * chunkProgressIncrement),
                    };
                  }
                  return curfile;
                })
              );
            }
            setFilesData((prevfiles) =>
              prevfiles.map((curfile) => {
                if (curfile.name == file.name) {
                  return {
                    ...curfile,
                    uploadProgress: Math.ceil(chunkNumber * chunkProgressIncrement),
                  };
                }
                return curfile;
              })
            );
            chunkNumber++;
            start = end;
            if (start + chunkSize < file.size) {
              end = start + chunkSize;
            } else {
              end = file.size + 1;
            }
            uploadNextChunk();
          }
        } catch (error) {
          uploadStatsRef.current.failed++;
          setIsLoading(false);
          if (error instanceof Error) {
            // Only show error toast if it's a single file upload or critical error
            if (uploadStatsRef.current.total === 1) {
              showErrorToast(`发生错误: ${error.message}`, true);
            }
          }
          setFilesData((prevfiles) =>
            prevfiles.map((curfile) => {
              if (curfile.name == file.name) {
                return {
                  ...curfile,
                  status: '上传失败',
                  type: `${file.name.substring(file.name.lastIndexOf('.') + 1, file.name.length).toUpperCase()}`,
                };
              }
              return curfile;
            })
          );
        }
      } else {
        uploadStatsRef.current.success++;
        setFilesData((prevfiles) =>
          prevfiles.map((curfile) => {
            if (curfile.name == file.name) {
              return {
                ...curfile,
                status: '新建',
                uploadProgress: 100,
                createdAt: new Date(),
              };
            }
            return curfile;
          })
        );
        setIsClicked(false);
        setIsLoading(false);

        // Show summary toast when all files are uploaded
        const stats = uploadStatsRef.current;
        if (stats.success + stats.failed === stats.total) {
          if (stats.total === 1) {
            // Single file: show simple success message
            showSuccessToast(`${file.name} 上传成功`);
          } else if (stats.failed === 0) {
            // Multiple files, all success
            showSuccessToast(`成功上传 ${stats.success} 个文件`);
          } else {
            // Multiple files with some failures
            showNormalToast(`上传完成：${stats.success} 个成功，${stats.failed} 个失败`);
          }
        }
      }
    };

    uploadNextChunk();
  };

  return (
    <>
      <SpotlightTarget
        id='dropzone'
        hasPulse={true}
        indicatorVariant='border'
        hasAnchorPortal={false}
        borderRadius={11}
      >
        <Dropzone
          loadingComponent={isLoading && <Loader title='上传中' />}
          isTesting={true}
          className='bg-none! dropzoneContainer'
          supportedFilesDescription={
            <Typography variant='body-small'>
              <Flex>
                <span>{buttonCaptions.dropzoneSpan}</span>
                <div className='align-self-center'>
                  <IconButtonWithToolTip
                    label='来源信息'
                    clean
                    text={
                      <Typography variant='body-small'>
                        <Flex gap='3' alignItems='flex-start'>
                          <span>Microsoft Office (.docx, .pptx, .xls, .xlsx)</span>
                          <span>PDF (.pdf)</span>
                          <span>图片 (.jpeg, .jpg, .png, .svg)</span>
                          <span>文本 (.html, .txt, .md)</span>
                        </Flex>
                      </Typography>
                    }
                  >
                    <InformationCircleIconOutline className='w-[22px] h-[22px]' />
                  </IconButtonWithToolTip>
                </div>
              </Flex>
            </Typography>
          }
          dropZoneOptions={{
            accept: {
              'application/pdf': ['.pdf'],
              'image/*': ['.jpeg', '.jpg', '.png', '.svg'],
              'text/html': ['.html'],
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
              'text/plain': ['.txt'],
              'application/vnd.ms-powerpoint': ['.pptx'],
              'application/vnd.ms-excel': ['.xls'],
              'text/markdown': ['.md'],
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
            },
            onDrop: (f: Partial<globalThis.File>[]) => {
              onDropHandler(f);
            },
            onDropRejected: (e) => {
              if (e.length) {
                // Show detailed error for rejected files
                const rejectedNames = e.map(item => item.file.name).join(', ');
                const message = e.length === 1
                  ? `文件 "${rejectedNames}" 不支持的格式。支持的格式：PDF, Word, Excel, PPT, 图片, HTML, TXT, Markdown`
                  : `${e.length} 个文件格式不支持：${rejectedNames}。支持的格式：PDF, Word, Excel, PPT, 图片, HTML, TXT, Markdown`;
                showErrorToast(message, true);
              }
            },
          }}
        />
      </SpotlightTarget>
    </>
  );
};

export default DropZone;
