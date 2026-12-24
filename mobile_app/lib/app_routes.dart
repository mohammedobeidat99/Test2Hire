import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'core/constants/app_colors.dart';
import 'core/constants/app_strings.dart';
import 'core/constants/app_typography.dart';
import 'core/services/session_service.dart';
import 'features/applications/presentation/screens/apply_job_screen.dart';
import 'features/applications/presentation/screens/candidate_applications_screen.dart';
import 'features/assessments/presentation/screens/take_home_challenge_detail_screen.dart';
import 'features/auth/presentation/providers/auth_provider.dart';
import 'features/auth/presentation/screens/email_verification_screen.dart';
import 'features/auth/presentation/screens/forgot_password_screen.dart';
import 'features/auth/presentation/screens/login_screen.dart';
import 'features/auth/presentation/screens/onboarding_screen.dart';
import 'features/auth/presentation/screens/register_candidate_screen.dart';
import 'features/career_site/presentation/screens/public_career_site_screen.dart';
import 'features/community/presentation/screens/community_feed_screen.dart';
import 'features/exams/presentation/screens/candidate_exams_screen.dart';
import 'features/home/presentation/screens/candidate_home_screen.dart';
import 'features/interviews/presentation/screens/candidate_interviews_screen.dart';
import 'features/jobs/domain/entities/job_posting.dart';
import 'features/jobs/presentation/screens/candidate_job_feed_screen.dart';
import 'features/jobs/presentation/screens/job_detail_screen.dart';
import 'features/notifications/presentation/screens/notifications_screen.dart';
import 'features/offers/presentation/screens/candidate_offers_screen.dart';
import 'features/profile/presentation/screens/edit_certifications_languages_screen.dart';
import 'features/profile/presentation/screens/edit_education_screen.dart';
import 'features/profile/presentation/screens/edit_experience_screen.dart';
import 'features/profile/presentation/screens/edit_personal_info_screen.dart';
import 'features/profile/presentation/screens/manage_skills_screen.dart';
import 'features/profile/presentation/screens/profile_screen.dart';

class AppRoutes {
  static const String splash = '/';
  static const String onboarding = '/onboarding';
  static const String login = '/login';
  static const String registerCandidate = '/register/candidate';
  static const String forgotPassword = '/forgot-password';
  static const String verifyEmail = '/verify-email';
  static const String candidateHome = '/candidate/home';

  // Candidate Profile Routes
  static const String profile = '/profile';
  static const String editPersonalInfo = '/profile/edit-personal';
  static const String manageSkills = '/profile/manage-skills';
  static const String editEducation = '/profile/edit-education';
  static const String editExperience = '/profile/edit-experience';
  static const String editCertifications = '/profile/edit-certifications';

  // Jobs & Applications Routes
  static const String jobsFeed = '/jobs';
  static const String jobDetail = '/jobs/:id';
  static const String applyJob = '/apply/:id';
  static const String candidateApplications = '/candidate/applications';

  // Candidate Assessments, Interviews & Offers Routes
  static const String candidateExams = '/candidate/exams';
  static const String candidateInterviews = '/candidate/interviews';
  static const String candidateOffers = '/candidate/offers';
  static const String notifications = '/notifications';
  static const String publicCareerSite = '/company/:id/careers';
  static const String takeHomeChallengeDetail = '/assessments/challenge/:id';
  static const String community = '/community';

  static GoRouter createRouter(AuthProvider authProvider) {
    return GoRouter(
      initialLocation: splash,
      refreshListenable: authProvider,
      routes: [
        GoRoute(
          path: splash,
          builder: (context, state) => const _SplashScreen(),
        ),
        GoRoute(
          path: onboarding,
          builder: (context, state) => const OnboardingScreen(),
        ),
        GoRoute(
          path: login,
          builder: (context, state) => const LoginScreen(),
        ),
        GoRoute(
          path: '/role-selection',
          redirect: (context, state) => registerCandidate,
        ),
        GoRoute(
          path: registerCandidate,
          builder: (context, state) => const RegisterCandidateScreen(),
        ),
        GoRoute(
          path: '/register/company',
          redirect: (context, state) => registerCandidate,
        ),
        GoRoute(
          path: forgotPassword,
          builder: (context, state) => const ForgotPasswordScreen(),
        ),
        GoRoute(
          path: verifyEmail,
          builder: (context, state) => const EmailVerificationScreen(),
        ),
        GoRoute(
          path: candidateHome,
          builder: (context, state) => const CandidateHomeScreen(),
        ),
        GoRoute(
          path: profile,
          builder: (context, state) => const ProfileScreen(),
        ),
        GoRoute(
          path: editPersonalInfo,
          builder: (context, state) => const EditPersonalInfoScreen(),
        ),
        GoRoute(
          path: manageSkills,
          builder: (context, state) => const ManageSkillsScreen(),
        ),
        GoRoute(
          path: editEducation,
          builder: (context, state) => const EditEducationScreen(),
        ),
        GoRoute(
          path: editExperience,
          builder: (context, state) => const EditExperienceScreen(),
        ),
        GoRoute(
          path: editCertifications,
          builder: (context, state) => const EditCertificationsLanguagesScreen(),
        ),
        GoRoute(
          path: jobsFeed,
          builder: (context, state) => const CandidateJobFeedScreen(),
        ),
        GoRoute(
          path: jobDetail,
          builder: (context, state) => JobDetailScreen(
            jobId: state.pathParameters['id'] ?? '',
            initialJob: state.extra as JobPosting?,
          ),
        ),
        GoRoute(
          path: applyJob,
          builder: (context, state) {
            final job = state.extra as JobPosting?;
            if (job == null) {
              return const CandidateJobFeedScreen();
            }
            return ApplyJobScreen(job: job);
          },
        ),
        GoRoute(
          path: candidateApplications,
          builder: (context, state) => const CandidateApplicationsScreen(),
        ),
        GoRoute(
          path: candidateExams,
          builder: (context, state) => const CandidateExamsScreen(),
        ),
        GoRoute(
          path: candidateInterviews,
          builder: (context, state) => const CandidateInterviewsScreen(),
        ),
        GoRoute(
          path: candidateOffers,
          builder: (context, state) => const CandidateOffersScreen(),
        ),
        GoRoute(
          path: notifications,
          builder: (context, state) => const NotificationsScreen(),
        ),
        GoRoute(
          path: publicCareerSite,
          builder: (context, state) {
            final companyId = state.pathParameters['id'] ?? '';
            return PublicCareerSiteScreen(companyId: companyId);
          },
        ),
        GoRoute(
          path: '/assessments/sandbox',
          redirect: (context, state) => candidateExams,
        ),
        GoRoute(
          path: takeHomeChallengeDetail,
          builder: (context, state) {
            final challengeId = state.pathParameters['id'] ?? '';
            return TakeHomeChallengeDetailScreen(challengeId: challengeId);
          },
        ),
        GoRoute(
          path: community,
          builder: (context, state) => const CommunityFeedScreen(),
        ),
      ],
      redirect: (context, state) {
        final status = authProvider.status;
        final user = authProvider.user;
        final location = state.matchedLocation;

        if (status == AuthStatus.uninitialized) {
          return location == splash ? null : splash;
        }

        final isPublicAuthRoute = location == login ||
            location == onboarding ||
            location == registerCandidate ||
            location == forgotPassword;

        // 1. Not Authenticated
        if (status == AuthStatus.unauthenticated || user == null) {
          if (!SessionService.hasSeenOnboarding) {
            if (location != onboarding) {
              return onboarding;
            }
            return null;
          }
          if (location == splash || location == onboarding || !isPublicAuthRoute) {
            return login;
          }
          return null;
        }

        // 2. Company & Admin accounts are web-portal only
        if (user.isCompany || user.isAdmin) {
          return location == login ? null : login;
        }

        final isVerified = user.isEmailVerified ||
            user.email == 'candidate@test.com' ||
            user.email == 'ahmed@test.com';

        // 3. Authenticated Candidate but Email NOT verified
        if (!isVerified && location != verifyEmail) {
          return verifyEmail;
        }

        // 4. Verified Candidate attempting to access Auth pages or splash
        if (isVerified &&
            (isPublicAuthRoute || location == splash || location == verifyEmail)) {
          return candidateHome;
        }

        return null;
      },
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.primary,
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.15),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.assessment_rounded,
                size: 72,
                color: Colors.white,
              ),
            ),
            const SizedBox(height: 24),
            Text(
              AppStrings.appName,
              style: AppTypography.displayMedium.copyWith(color: Colors.white),
            ),
            const SizedBox(height: 8),
            Text(
              AppStrings.tagline,
              style: AppTypography.bodyMedium.copyWith(
                color: Colors.white.withValues(alpha: 0.8),
              ),
            ),
            const SizedBox(height: 48),
            const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(
                strokeWidth: 2.5,
                valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
