import dynamic from 'next/dynamic';

export default dynamic(() => import('../client-pages/config'), {ssr: false});
