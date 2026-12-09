import dynamic from 'next/dynamic';

export default dynamic(() => import('../client-pages/cropper'), {ssr: false});
