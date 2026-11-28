import dynamic from 'next/dynamic';

export default dynamic(async () => import('../views/editor'), {ssr: false});
