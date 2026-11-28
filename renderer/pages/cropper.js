import dynamic from 'next/dynamic';

export default dynamic(async () => import('../views/cropper'), {ssr: false});
