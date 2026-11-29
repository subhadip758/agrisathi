import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

const RecentActivity = ({ activities }) => {
  const { language } = useLanguage();
  const rTxt = {
    en: { title: 'Recent Activity', empty: 'No recent activity', hint: 'Start using features to see your activity here', justNow: 'Just now', viewAll: 'View All Activity' },
    hi: { title: 'हाल की गतिविधि', empty: 'कोई हालिया गतिविधि नहीं', hint: 'अपनी गतिविधि देखने के लिए सुविधाओं का उपयोग करें', justNow: 'अभी', viewAll: 'सभी गतिविधियां देखें' },
    bn: { title: 'সাম্প্রতিক কার্যক্রম', empty: 'কোনো সাম্প্রতিক কার্যক্রম নেই', hint: 'আপনার কার্যক্রম দেখতে ফিচারগুলো ব্যবহার করুন', justNow: 'এইমাত্র', viewAll: 'সব কার্যক্রম দেখুন' },
  }[language] || { title: 'Recent Activity', empty: 'No recent activity', hint: 'Start using features to see your activity here', justNow: 'Just now', viewAll: 'View All Activity' };
  const getActivityIcon = (type) => {
    switch (type) {
      case 'crop_recommendation':
        return (
          <div className="bg-green-100 rounded-full p-2">
            <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
            </svg>
          </div>
        );
      case 'soil_analysis':
        return (
          <div className="bg-yellow-100 rounded-full p-2">
            <svg className="w-5 h-5 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
            </svg>
          </div>
        );
      case 'irrigation':
        return (
          <div className="bg-blue-100 rounded-full p-2">
            <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
          </div>
        );
      case 'yield_prediction':
        return (
          <div className="bg-purple-100 rounded-full p-2">
            <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
        );
      default:
        return (
          <div className="bg-gray-100 rounded-full p-2">
            <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
    }
  };

  const formatTimeAgo = (date) => {
    const now = new Date();
    const activityDate = new Date(date);
    const diffInMs = now - activityDate;
    const diffInMinutes = Math.floor(diffInMs / 60000);
    const diffInHours = Math.floor(diffInMinutes / 60);
    const diffInDays = Math.floor(diffInHours / 24);

    if (diffInDays > 0) {
      return language === 'bn' ? `${diffInDays} দিন আগে` : language === 'hi' ? `${diffInDays} दिन पहले` : `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
    } else if (diffInHours > 0) {
      return language === 'bn' ? `${diffInHours} ঘণ্টা আগে` : language === 'hi' ? `${diffInHours} घंटे पहले` : `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
    } else if (diffInMinutes > 0) {
      return language === 'bn' ? `${diffInMinutes} মিনিট আগে` : language === 'hi' ? `${diffInMinutes} मिनट पहले` : `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`;
    } else {
      return rTxt.justNow;
    }
  };

  if (!activities || activities.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-md p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">{rTxt.title}</h3>
        <div className="flex flex-col items-center justify-center py-12 text-gray-500">
          <svg className="w-16 h-16 mb-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p>{rTxt.empty}</p>
          <p className="text-sm">{rTxt.hint}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h3 className="text-lg font-semibold text-gray-800 mb-4">{rTxt.title}</h3>
      
      <div className="space-y-4">
        {activities.map((activity, index) => (
          <div
            key={index}
            className="flex items-start space-x-4 p-3 hover:bg-gray-50 rounded-lg transition-colors cursor-pointer"
          >
            {getActivityIcon(activity.type)}
            
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {activity.title}
              </p>
              <p className="text-xs text-gray-600 mt-1">
                {activity.description}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {formatTimeAgo(activity.date)}
              </p>
            </div>

            {activity.status && (
              <span
                className={`flex-shrink-0 px-2 py-1 text-xs font-semibold rounded-full ${
                  activity.status === 'completed'
                    ? 'bg-green-100 text-green-800'
                    : activity.status === 'pending'
                    ? 'bg-yellow-100 text-yellow-800'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                {activity.status}
              </span>
            )}
          </div>
        ))}
      </div>

      {activities.length > 5 && (
        <button className="w-full mt-4 text-sm text-green-600 hover:text-green-700 font-medium">
          {rTxt.viewAll} →
        </button>
      )}
    </div>
  );
};

export default RecentActivity;